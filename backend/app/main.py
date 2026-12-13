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
from .services.guardrails import check_input, redact_pii, scan_document_text
from .services.metrics_store import MetricsStore
from .services.evaluator import accuracy_of, judge_answer, proxy_scores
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
metrics = MetricsStore()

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
    accuracy_pct: Optional[float] = Field(None, description="Blended accuracy score 0-100 (proxy instantly, refined by async judge)")
    request_id: Optional[str] = Field(None, description="Metrics record id for dashboard deep-link")


class FeedbackRequest(BaseModel):
    request_id: str = Field(..., description="Metrics record id from chat response")
    vote: str = Field(..., description="'up', 'down', or 'clear' (undo my vote)")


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
async def chat(request: ChatRequest, background_tasks: BackgroundTasks):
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

        # Layer 1: input guardrails (rate → injection → pii → toxic → off-topic)
        guard = check_input(request.query, session_id)
        if guard.action == "block":
            entry = metrics.record({
                "session_id": session_id,
                "query": redact_pii(request.query)[:500],
                "answer": guard.message,
                "sources_count": 0,
                "guardrail_action": "block",
                "guardrail_category": guard.category,
                "latency_ms": int((time.time() - start_time) * 1000),
            })
            return ChatResponse(
                answer=guard.message or "",
                sources=[],
                session_id=session_id,
                processing_time=round(time.time() - start_time, 2),
                accuracy_pct=None,
                request_id=entry["id"],
            )

        # Get response from RAG engine
        result = await rag_engine.chat(
            query=request.query,
            session_id=session_id,
            top_k=request.top_k
        )
        log.info(f"Result  ={result}")

        processing_time = time.time() - start_time
        log.info(f"hey processing_time ={processing_time}")

        # Instant proxy scores (no model call) on full retrieved contexts
        contexts = result.get("contexts", [])
        scores = proxy_scores(request.query, result["answer"], contexts)
        accuracy = accuracy_of(scores)
        entry = metrics.record({
            "session_id": session_id,
            "query": redact_pii(request.query)[:500],
            "answer": redact_pii(result["answer"])[:1000],
            "sources_count": len(result["sources"]),
            "doc_ids": sorted({s.get("filename", "?") for s in result["sources"]}),
            "guardrail_action": "allow",
            "faithfulness_pct": scores["faithfulness_pct"],
            "relevancy_pct": scores["relevancy_pct"],
            "precision_pct": scores["precision_pct"],
            "accuracy_pct": accuracy,
            "latency_ms": int(processing_time * 1000),
        })
        # Async local-LLM judge refines the record without blocking chat
        background_tasks.add_task(
            _judge_and_refine,
            entry["id"], request.query,
            "\n---\n".join(contexts)[:2500], result["answer"],
        )

        return ChatResponse(
            answer=result["answer"],
            sources=result["sources"],
            session_id=session_id,
            processing_time=round(processing_time, 2),
            accuracy_pct=accuracy,
            request_id=entry["id"],
        )

    except Exception as e:
        log.error(e)
        raise HTTPException(status_code=500, detail=f"Chat failed: {str(e)}")


async def _judge_and_refine(request_id: str, query: str,
                            context: str, answer: str) -> None:
    """Background local-judge: refine metrics record with real scores."""
    try:
        scores = await judge_answer(rag_engine.llm, query, context, answer)
        if not scores:
            return
        jf = scores.get("judge_faithfulness", 0) or 0
        jr = scores.get("judge_relevancy", 0) or 0
        prev = next((e for e in metrics.ring
                     if e.get("id") == request_id), {})
        prec = prev.get("precision_pct", 0) or 0
        scores["accuracy_pct"] = round(0.5 * jf + 0.3 * jr + 0.2 * prec, 1)
        metrics.refine(request_id, scores)
    except Exception as e:
        log.error(f"judge refine failed: {e}")


@app.get("/metrics/overview", tags=["Metrics"])
async def metrics_overview():
    """Dashboard KPIs: accuracy averages, block rate, latency percentiles."""
    return metrics.overview()


@app.get("/metrics/requests", tags=["Metrics"])
async def metrics_requests(limit: int = 50, offset: int = 0):
    """Per-request log with accuracy % (newest first)."""
    return metrics.requests(limit=min(limit, 200), offset=offset)


@app.get("/metrics/timeseries", tags=["Metrics"])
async def metrics_timeseries(bucket: str = "hour", limit: int = 48):
    """Accuracy/latency buckets for dashboard graphs."""
    return metrics.timeseries(bucket=bucket, limit=min(limit, 200))


@app.get("/guardrails/events", tags=["Metrics"])
async def guardrail_events(limit: int = 50):
    """Blocked-request feed for the dashboard."""
    return metrics.guardrail_events(limit=min(limit, 200))


@app.post("/metrics/feedback", tags=["Metrics"])
async def metrics_feedback(body: FeedbackRequest):
    """Thumbs up/down on a response → golden-set candidate signal.

    vote='clear' undoes the voter's own vote (sets it back to None).
    """
    if body.vote not in ("up", "down", "clear"):
        raise HTTPException(status_code=400, detail="vote must be 'up', 'down', or 'clear'")
    rec = metrics.feedback(body.request_id, None if body.vote == "clear" else body.vote)
    if rec is None:
        raise HTTPException(status_code=404, detail="request_id not found")
    return {"ok": True}


@app.post("/metrics/reset", tags=["Metrics"])
async def metrics_reset():
    """Wipe all dashboard metrics (requests, votes, judge scores).

    Scope is metrics only — documents and vectors are untouched.
    """
    removed = metrics.reset()
    return {"ok": True, "removed": removed}


@app.post("/chat/stream", tags=["Chat"])
async def chat_stream(request: ChatRequest, background_tasks: BackgroundTasks):
    """
    Stream chat responses from the RAG system.
    """
    from fastapi.responses import StreamingResponse
    import asyncio
    import json as _json
    import time as _time

    t0 = _time.time()
    session_id = request.session_id or str(uuid.uuid4())

    # Layer 1 input gate applies to streaming too
    guard = check_input(request.query, session_id)

    async def generate():
        if guard.action == "block":
            entry = metrics.record({
                "session_id": session_id,
                "query": redact_pii(request.query)[:500],
                "answer": guard.message,
                "sources_count": 0,
                "guardrail_action": "block",
                "guardrail_category": guard.category,
                "latency_ms": int((_time.time() - t0) * 1000),
            })
            yield f"data: {_json.dumps({'type': 'sources', 'sources': []})}\n\n"
            yield f"data: {_json.dumps({'type': 'content', 'content': guard.message})}\n\n"
            yield f"data: {_json.dumps({'type': 'done', 'accuracy_pct': None, 'request_id': entry['id']})}\n\n"
            yield "data: [DONE]\n\n"
            return

        sources: list = []
        parts: list = []
        async for chunk in rag_engine.chat_stream(
            query=request.query,
            session_id=session_id,
            top_k=request.top_k
        ):
            try:
                msg = _json.loads(chunk)
                if msg.get("type") == "sources":
                    sources = msg.get("sources", [])
                elif msg.get("type") == "content":
                    parts.append(msg.get("content", ""))
            except Exception:
                pass
            yield f"data: {chunk}\n\n"

        answer = "".join(parts)
        previews = [s.get("content_preview", "") for s in sources]
        scores = proxy_scores(request.query, answer, previews)
        accuracy = accuracy_of(scores)
        entry = metrics.record({
            "session_id": session_id,
            "query": redact_pii(request.query)[:500],
            "answer": redact_pii(answer)[:1000],
            "sources_count": len(sources),
            "guardrail_action": "allow",
            "faithfulness_pct": scores["faithfulness_pct"],
            "relevancy_pct": scores["relevancy_pct"],
            "precision_pct": scores["precision_pct"],
            "accuracy_pct": accuracy,
            "latency_ms": int((_time.time() - t0) * 1000),
        })
        background_tasks.add_task(
            _judge_and_refine, entry["id"], request.query,
            "\n---\n".join(previews)[:2500], answer,
        )
        yield f"data: {_json.dumps({'type': 'done', 'accuracy_pct': accuracy, 'request_id': entry['id']})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        background=background_tasks,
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

        # Layer 2 ingestion scan: drop chunks carrying indirect prompt
        # injection; quarantine the whole doc if nothing trustworthy remains.
        trusted = []
        quarantined = 0
        for ch in chunks:
            scan = scan_document_text(ch.content)
            if scan.action == "block":
                quarantined += 1
                log.error(f"quarantined chunk {ch.chunk_index} of {doc_id}: {scan.matches}")
            else:
                ch.metadata["trusted"] = True
                trusted.append(ch)
        if quarantined:
            metrics.record({
                "session_id": "ingestion",
                "query": f"ingest:{original_filename}"[:200],
                "answer": f"quarantined {quarantined}/{len(chunks)} chunks",
                "sources_count": 0,
                "guardrail_action": "block",
                "guardrail_category": "indirect_injection",
                "latency_ms": 0,
            })
        if not trusted:
            raise ValueError("Document quarantined: no trustworthy content found")
        chunks = trusted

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