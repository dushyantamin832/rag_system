"""
Tests for the RAG System API.
"""

import pytest
from fastapi.testclient import TestClient
from pathlib import Path

from ..main import app

client = TestClient(app)


def test_root():
    """Test root endpoint."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert "name" in data
    assert "version" in data


def test_health_check():
    """Test health check endpoint."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "components" in data


def test_list_documents():
    """Test list documents endpoint."""
    response = client.get("/documents")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_get_stats():
    """Test stats endpoint."""
    response = client.get("/stats")
    assert response.status_code == 200
    data = response.json()
    assert "documents" in data
    assert "chunks" in data


def test_chat_without_documents(monkeypatch):
    """Test chat endpoint with no documents (strictly docs-only refusal, no LLM call).

    Hermetic: stubs retrieval to empty + chunk count to 0 so persisted
    volumes (which may hold docs) can't leak into the assertion.
    """
    from ..api.deps import rag_engine

    async def _empty_retrieve(query: str, top_k: int = 3):
        return []
    # NOTE: RAGEngine._retrieve is sync; keep stub sync (no async def).
    def _empty_retrieve_sync(query: str, top_k: int = 3):
        return []

    monkeypatch.setattr(rag_engine, "_retrieve", _empty_retrieve_sync)
    monkeypatch.setattr(
        rag_engine.vector_store, "get_chunk_count", lambda: 0
    )
    response = client.post(
        "/chat",
        json={"query": "What is AI?", "top_k": 3}
    )
    assert response.status_code == 200
    data = response.json()
    assert "answer" in data
    assert "sources" in data
    assert "session_id" in data
    assert data["sources"] == []
    # Docs-only mode: must refuse, never answer from general knowledge.
    assert data["answer"] in (
        "I couldn't find that in your documents.",
        "No documents have been uploaded yet. Please upload a document first.",
    )
    assert "general answer" not in data["answer"].lower()


def test_smalltalk_intent_includes_greeting_help():
    """Greeting+help must route to smalltalk (no retrieval, no refusal)."""
    from ..api.deps import rag_engine

    assert rag_engine._classify_intent("hi") == "smalltalk"
    assert rag_engine._classify_intent("hi i need help") == "smalltalk"
    assert rag_engine._classify_intent("What can you do?") == "smalltalk"
    assert rag_engine._classify_intent("What is AI?") == "document-seeking"
    assert rag_engine._classify_intent("What is the refund policy?") == "document-seeking"


def test_pdf_extractor_flag_dispatch():
    """Extractor flag must select the backend and reject unknown values."""
    from ..services.document_processor import DocumentProcessor

    assert DocumentProcessor(pdf_extractor="pymupdf").pdf_extractor == "pymupdf"
    assert DocumentProcessor(pdf_extractor="pypdf").pdf_extractor == "pypdf"
    with pytest.raises(ValueError, match="Unknown pdf_extractor"):
        DocumentProcessor(pdf_extractor="tesseract")


def test_pdf_extractors_agree_on_sample():
    """Both extractors must read the sample PDF with [Page N] formatting."""
    from ..services.document_processor import DocumentProcessor

    pdfs = list(Path("/app/uploads").glob("*.pdf"))
    if not pdfs:
        pytest.skip("no sample PDF in /app/uploads")
    for flag in ("pymupdf", "pypdf"):
        text = DocumentProcessor(pdf_extractor=flag)._extract_pdf(str(pdfs[0]))
        assert "[Page 1]" in text
        assert len(text) > 100