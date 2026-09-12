"""
Tests for the RAG System API.
"""

import pytest
from fastapi.testclient import TestClient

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


def test_chat_without_documents():
    """Test chat endpoint with no documents (strictly docs-only refusal, no LLM call)."""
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
    from ..main import rag_engine

    assert rag_engine._classify_intent("hi") == "smalltalk"
    assert rag_engine._classify_intent("hi i need help") == "smalltalk"
    assert rag_engine._classify_intent("What can you do?") == "smalltalk"
    assert rag_engine._classify_intent("What is AI?") == "document-seeking"
    assert rag_engine._classify_intent("What is the refund policy?") == "document-seeking"