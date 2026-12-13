"""Document upload, listing, status and deletion."""

import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import List

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from ...core.config import settings
from ...core.logging import log
from ...schemas.documents import DocumentInfo
from ...services.guardrails import scan_document_text
from ..deps import (
    UPLOAD_DIR, doc_processor, hybrid_store, metrics, processing_tasks, vector_store,
)

router = APIRouter()


@router.post("/documents/upload", response_model=DocumentInfo, tags=["Documents"])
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
    filename = Path(file.filename).name  # drop any client-supplied directories
    file_ext = Path(filename).suffix.lower()
    
    if file_ext not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {', '.join(allowed_extensions)}"
        )
    
    if file.size and file.size > settings.MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Limit: {settings.MAX_FILE_SIZE // (1024 * 1024)} MB",
        )

    # Generate unique document ID
    doc_id = str(uuid.uuid4())
    safe_filename = f"{doc_id}_{filename}"
    file_path = UPLOAD_DIR / safe_filename
    upload_date = datetime.now().isoformat()
    
    try:
        # Save uploaded file
        with open(file_path, "wb") as buffer:
            await run_in_threadpool(shutil.copyfileobj, file.file, buffer)

        # Register task BEFORE background work starts so polling sees it.
        processing_tasks[doc_id] = {
            "id": doc_id,
            "filename": filename,
            "upload_date": upload_date,
            "status": "processing",
            "progress": 5,
            "stage": "Queued for text extraction",
            "chunk_count": 0,
            "error": None,
        }
        
        # Process document in background
        background_tasks.add_task(
            process_document_task,
            doc_id=doc_id,
            file_path=str(file_path),
            original_filename=filename
        )
        
        return DocumentInfo(
            id=doc_id,
            filename=filename,
            upload_date=upload_date,
            status="processing"
        )
        
    except Exception as e:
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@router.get("/documents", response_model=List[DocumentInfo], tags=["Documents"])
def list_documents():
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
        for t in list(processing_tasks.values())
        if t["id"] not in stored_ids and t["status"] in ("processing", "failed")
    ]
    return [*pending, *stored]


@router.get("/documents/{doc_id}/status", tags=["Documents"])
def get_document_status(doc_id: str):
    """Poll ingestion progress for a single document (no manual refresh needed)."""
    if doc_id in processing_tasks:
        return processing_tasks[doc_id]
    for doc in vector_store.list_documents():
        if doc["id"] == doc_id:
            return {**doc, "progress": 100, "stage": "Ready", "error": None}
    raise HTTPException(status_code=404, detail=f"Document {doc_id} not found")


@router.delete("/documents/{doc_id}", tags=["Documents"])
def delete_document(doc_id: str):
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
                ch.metadata["filename"] = original_filename  # not the on-disk name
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
