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
doc_processor = DocumentProcessor()
vector_store = VectorStore()
rag_engine = RAGEngine(vector_store)

# Ensure upload directory exists
UPLOAD_DIR = Path(settings.UPLOAD_DIR)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# Pydantic Models
class ChatRequest(BaseModel):
    query: str = Field(..., description="User query")
    session_id: Optional[str] = Field(None, description="Chat session ID")
    top_k: int = Field(5, description="Number of relevant documents to retrieve")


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
    
    try:
        # Save uploaded file
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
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
            upload_date=datetime.now().isoformat(),
            status="processing"
        )
        
    except Exception as e:
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@app.get("/documents", response_model=List[DocumentInfo], tags=["Documents"])
async def list_documents():
    """List all uploaded documents."""
    return vector_store.list_documents()


@app.delete("/documents/{doc_id}", tags=["Documents"])
async def delete_document(doc_id: str):
    """Delete a document and its embeddings."""
    try:
        vector_store.delete_document(doc_id)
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
    try:
        # Extract text from document
        chunks = doc_processor.process_file(file_path, doc_id)
        
        # Add to vector store
        vector_store.add_document(
            doc_id=doc_id,
            filename=original_filename,
            chunks=chunks
        )
        
        log.info(f"Document {doc_id} processed successfully with {len(chunks)} chunks")
        
    except Exception as e:
        log.info(f"Error processing document {doc_id}: {str(e)}")
        raise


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