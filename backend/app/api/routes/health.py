"""Root, health and statistics routes."""

import os
from pathlib import Path

from fastapi import APIRouter

from ...schemas.health import HealthCheck
from ..deps import UPLOAD_DIR, doc_processor, rag_engine, vector_store

router = APIRouter()


@router.get("/", tags=["Health"])
async def root():
    """Root endpoint with API info."""
    return {
        "name": "RAG System API",
        "version": "1.0.0",
        "docs": "/docs",
        "health": "/health"
    }


@router.get("/health", response_model=HealthCheck, tags=["Health"])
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


@router.get("/stats", tags=["Statistics"])
async def get_stats():
    """Get system statistics."""
    return {
        "documents": vector_store.get_document_count(),
        "chunks": vector_store.get_chunk_count(),
        "storage_size": vector_store.get_storage_size(),
        "upload_dir_size": get_directory_size(UPLOAD_DIR)
    }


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
