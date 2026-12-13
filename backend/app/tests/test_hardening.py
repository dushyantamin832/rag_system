"""Regression checks for upload validation and metrics persistence."""

from fastapi.testclient import TestClient

from ..api.routes import documents
from ..main import app
from ..services.metrics_store import MetricsStore

client = TestClient(app)


def test_metrics_patches_keep_history(tmp_path):
    path = str(tmp_path / "m.jsonl")
    store = MetricsStore(path=path, ring_size=2)
    ids = [store.record({"query": str(i)})["id"] for i in range(4)]
    store.feedback(ids[-1], "up")
    assert len(open(path).readlines()) == 5  # 4 records + 1 patch, nothing dropped

    reloaded = MetricsStore(path=path, ring_size=10)
    assert [r["query"] for r in reloaded.requests()] == ["3", "2", "1", "0"]
    assert reloaded.requests()[0]["feedback"] == "up"


def test_upload_strips_directories(tmp_path, monkeypatch):
    monkeypatch.setattr(documents, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(documents, "process_document_task", lambda **_: None)
    res = client.post("/documents/upload", files={"file": ("../../evil.txt", b"x")})
    assert res.status_code == 200
    assert res.json()["filename"] == "evil.txt"
    assert [p.name.endswith("_evil.txt") for p in tmp_path.iterdir()] == [True]
    documents.processing_tasks.pop(res.json()["id"])


def test_upload_size_limit(monkeypatch):
    monkeypatch.setattr(documents.settings, "MAX_FILE_SIZE", 3)
    res = client.post("/documents/upload", files={"file": ("big.txt", b"xxxx")})
    assert res.status_code == 413


def test_top_k_bounds():
    assert client.post("/chat", json={"query": "hi", "top_k": 999}).status_code == 422


def test_cors_rejects_unknown_origin():
    ok = client.get("/", headers={"Origin": "http://localhost:3000"})
    bad = client.get("/", headers={"Origin": "http://evil.example"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-origin" not in bad.headers


def test_stream_reports_llm_failure_and_hides_contexts(monkeypatch):
    from ..api.deps import rag_engine

    async def _boom(**_):
        yield '{"type": "contexts", "contexts": ["secret full chunk"]}'
        raise ConnectionError("ollama down")

    monkeypatch.setattr(rag_engine, "chat_stream", _boom)
    res = client.post("/chat/stream", json={"query": "What is the refund policy?"})
    assert '"type": "error"' in res.text and res.text.endswith("data: [DONE]\n\n")
    assert "secret full chunk" not in res.text
