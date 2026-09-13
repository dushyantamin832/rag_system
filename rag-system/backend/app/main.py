"""
RAG System Backend API
FastAPI application for document ingestion and chat with RAG capabilities.
"""

import os
import uuid
import shutil
from typing import List, Optional
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, File, UploadFile, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .services.document_processor import DocumentProcessor
from .services.vector_store import VectorStore
from .services.rag_engine import RAGEngine
from .config import settings
from .common.logger import log

# Initialize FastAPI app
app = FastAPI(
    title="RAG System API",
    description="Retrieval-Augmented Generation system for business documents",
    version="1.0.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize services
doc_processor = DocumentProcessor(
    chunk_size=settings.CHUNK_SIZE,
    chunk_overlap=settings.CHUNK_OVERLAP,
    pdf_extractor=getattr(settings, "PDF_EXTRACTOR", "pymupdf"),
)
vector_store = VectorStore()
try:
    from .services.hybrid_store import HybridStore
    hybrid_store = HybridStore()
    if not hybrid_store.ids:
        hybrid_store.rebuild_from_vectors(vector_store)
except Exception as e:
    log.error(f"HybridStore disabled: {e}")
    hybrid_store = None
rag_engine = RAGEngine(vector_store, hybrid_store=hybrid_store)

log.info(
    f"DocumentProcessor: pdf_extractor={doc_processor.pdf_extractor} "
    f"chunk_size={settings.CHUNK_SIZE} chunk_overlap={settings.CHUNK_OVERLAP}"
)

# In-memory registry for background ingestion tasks.
# Merged into GET /documents so the UI can poll without manual refresh.
# {doc_id: {id, filename, upload_date, status, progress, stage, chunk_count, error}}
processing_tasks: dict = {}

# Ensure upload directory exists
UPLOAD_DIR = Path(settings.UPLOAD_DIR)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# Pydantic Models
class ChatRequest(BaseModel):
    query: str = Field(..., description="User query")
    session_id: Optional[str] = Field(None, description="Chat session ID")
    top_k: int = Field(3, description="Number of relevant documents to retrieve")


class ChatResponse(BaseModel):
    answer: str
    sources: List[dict]
    session_id: str
    processing_time: float


class DocumentInfo(BaseModel):
    id: str
    filename: str
    upload_date: str
    status: str
    chunk_count: Optional[int] = None


class HealthCheck(BaseModel):
    status: str
    version: str
    components: dict


# API Endpoints
@app.get("/", tags=["Health"])
async def root():
    """Root endpoint with API info."""
    return {
        "name": "RAG System API",
        "version": "1.0.0",
        "docs": "/docs",
        "health": "/health"
    }


@app.get("/health", response_model=HealthCheck, tags=["Health"])
async def health_check():
    """Health check endpoint."""
    return HealthCheck(
        status="healthy",
        version="1.0.0",
        components={
            "vector_store": vector_store.health_check(),
            "document_processor": doc_processor.health_check(),
            "rag_engine": rag_engine.health_check()
        }
    )


@app.post("/documents/upload", response_model=DocumentInfo, tags=["Documents"])
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(..., description="Document to upload (PDF, DOCX, TXT)")
):
    """
    Upload and process a business document.
    Supports PDF, DOCX, and TXT files.
    """
    # Validate file extension
    allowed_extensions = {'.pdf', '.docx', '.txt', '.md'}
    file_ext = Path(file.filename).suffix.lower()
    
    if file_ext not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {', '.join(allowed_extensions)}"
        )
    
    # Generate unique document ID
    doc_id = str(uuid.uuid4())
    safe_filename = f"{doc_id}_{file.filename}"
    file_path = UPLOAD_DIR / safe_filename
    upload_date = datetime.now().isoformat()
    
    try:
        # Save uploaded file
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Register task BEFORE background work starts so polling sees it.
        processing_tasks[doc_id] = {
            "id": doc_id,
            "filename": file.filename,
            "upload_date": upload_date,
            "status": "processing",
            "progress": 5,
            "stage": "Queued for text extraction",
            "chunk_count": 0,
            "error": None,
        }
        
        log.info("started processing the doc")
        # Process document in background
        background_tasks.add_task(
            process_document_task,
            doc_id=doc_id,
            file_path=str(file_path),
            original_filename=file.filename
        )
        
        return DocumentInfo(
            id=doc_id,
            filename=file.filename,
            upload_date=upload_date,
            status="processing"
        )
        
    except Exception as e:
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@app.get("/documents", response_model=List[DocumentInfo], tags=["Documents"])
async def list_documents():
    """List all uploaded documents, including in-progress uploads."""
    stored = vector_store.list_documents()
    # Warn-only stale-vector check: chunks extracted with a different PDF
    # extractor flag than the active one (re-upload to refresh vectors).
    # "unknown" = ingested before extractor tagging (legacy pypdf-era).
    active = doc_processor.pdf_extractor
    stale = {
        d["filename"]
        for d in stored
        if d.get("extractor") not in (None, "unknown", "native", active)
    }
    legacy = {
        d["filename"]
        for d in stored
        if d.get("extractor") in (None, "unknown")
        and d["filename"].lower().endswith(".pdf")
    }
    if stale:
        log.info(
            f"Stale vectors: {sorted(stale)} were extracted with a different "
            f"PDF extractor than active={active}. Re-upload to refresh."
        )
    if legacy:
        log.info(
            f"Possibly stale vectors (pre-tagging, likely pypdf-era): "
            f"{sorted(legacy)}. Active extractor={active}; "
            f"re-upload to refresh."
        )
    stored_ids = {d["id"] for d in stored}
    # Merge pending tasks that haven't landed in ChromaDB yet.
    pending = [
        DocumentInfo(
            id=t["id"],
            filename=t["filename"],
            upload_date=t["upload_date"],
            status=t["status"],
            chunk_count=t.get("chunk_count", 0),
        )
        for t in processing_tasks.values()
        if t["id"] not in stored_ids and t["status"] in ("processing", "failed")
    ]
    return [*pending, *stored]


@app.get("/documents/{doc_id}/status", tags=["Documents"])
async def get_document_status(doc_id: str):
    """Poll ingestion progress for a single document (no manual refresh needed)."""
    if doc_id in processing_tasks:
        return processing_tasks[doc_id]
    for doc in vector_store.list_documents():
        if doc["id"] == doc_id:
            return {**doc, "progress": 100, "stage": "Ready", "error": None}
    raise HTTPException(status_code=404, detail=f"Document {doc_id} not found")


@app.delete("/documents/{doc_id}", tags=["Documents"])
async def delete_document(doc_id: str):
    """Delete a document and its embeddings."""
    try:
        vector_store.delete_document(doc_id)
        try:
            if hybrid_store is not None:
                hybrid_store.delete_document(doc_id)
        except Exception as e:
            log.error(f"BM25 delete failed for {doc_id}: {e}")
        processing_tasks.pop(doc_id, None)
        # Remove uploaded files matching {doc_id}_* pattern
        for f in UPLOAD_DIR.glob(f"{doc_id}_*"):
            try:
                f.unlink()
            except Exception:
                pass
        return {"message": f"Document {doc_id} deleted successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Deletion failed: {str(e)}")


@app.post("/chat", response_model=ChatResponse, tags=["Chat"])
async def chat(request: ChatRequest):
    """
    Chat with the RAG system.
    Retrieves relevant documents and generates an answer.
    """
    import time
    start_time = time.time()
    
    try:
        # Generate session ID if not provided
        session_id = request.session_id or str(uuid.uuid4())
        log.info(f"session_id  ={session_id}")
        # Get response from RAG engine
        result = await rag_engine.chat(
            query=request.query,
            session_id=session_id,
            top_k=request.top_k
        )
        log.info(f"Result  ={result}")
        
        processing_time = time.time() - start_time
        log.info(f"hey processing_time ={processing_time}")
        
        return ChatResponse(
            answer=result["answer"],
            sources=result["sources"],
            session_id=session_id,
            processing_time=round(processing_time, 2)
        )
        
    except Exception as e:
        log.error(e)
        raise HTTPException(status_code=500, detail=f"Chat failed: {str(e)}")


@app.post("/chat/stream", tags=["Chat"])
async def chat_stream(request: ChatRequest):
    """
    Stream chat responses from the RAG system.
    """
    from fastapi.responses import StreamingResponse
    
    async def generate():
        session_id = request.session_id or str(uuid.uuid4())
        
        async for chunk in rag_engine.chat_stream(
            query=request.query,
            session_id=session_id,
            top_k=request.top_k
        ):
            yield f"data: {chunk}\n\n"
        
        yield "data: [DONE]\n\n"
    
    return StreamingResponse(
        generate(),
        media_type="text/event-stream"
    )


@app.get("/stats", tags=["Statistics"])
async def get_stats():
    """Get system statistics."""
    return {
        "documents": vector_store.get_document_count(),
        "chunks": vector_store.get_chunk_count(),
        "storage_size": vector_store.get_storage_size(),
        "upload_dir_size": get_directory_size(UPLOAD_DIR)
    }


# Background task for document processing
def process_document_task(doc_id: str, file_path: str, original_filename: str):
    """Process document in background task."""
    def _set(progress: int, stage: str, chunk_count: int = 0):
        if doc_id in processing_tasks:
            processing_tasks[doc_id].update(
                {"progress": progress, "stage": stage, "chunk_count": chunk_count}
            )

    try:
        _set(15, "Extracting text")
        # Extract text from document
        chunks = doc_processor.process_file(file_path, doc_id)

        _set(65, f"Embedding {len(chunks)} chunks", chunk_count=len(chunks))
        # Add to vector store
        vector_store.add_document(
            doc_id=doc_id,
            filename=original_filename,
            chunks=chunks
        )
        # Mirror into BM25 sparse index (hybrid retrieval)
        try:
            if hybrid_store is not None:
                hybrid_store.add_document(doc_id=doc_id, chunks=chunks)
        except Exception as e:
            log.error(f"BM25 mirror failed for {doc_id}: {e}")

        log.info(f"Document {doc_id} processed successfully with {len(chunks)} chunks")
        # Mark complete; keep briefly so polling UI sees 100% before it
        # disappears into the vector-store listing.
        if doc_id in processing_tasks:
            processing_tasks[doc_id].update(
                {
                    "status": "processed",
                    "progress": 100,
                    "stage": "Ready",
                    "chunk_count": len(chunks),
                }
            )
        
    except Exception as e:
        log.info(f"Error processing document {doc_id}: {str(e)}")
        if doc_id in processing_tasks:
            processing_tasks[doc_id].update(
                {"status": "failed", "stage": "Processing failed", "error": str(e)}
            )


def get_directory_size(path: Path) -> int:
    """Get total size of directory in bytes."""
    total = 0
    if path.exists():
        for entry in os.scandir(path):
            if entry.is_file():
                total += entry.stat().st_size
            elif entry.is_dir():
                total += get_directory_size(Path(entry.path))
    return total


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)