"""Hybrid retrieval regression tests (no Ollama/services required)."""

from app.services.query_prep import extract_exact_terms, normalize_query, tokenize
from app.services.document_processor import DocumentProcessor


def test_clean_text_preserves_tables_and_pages():
    p = DocumentProcessor()
    raw = "Hello   world\n\n[Page 2]\n| a | b |\n| 1 | 2 |"
    cleaned = p._clean_text(raw)
    assert "[Page 2]" in cleaned
    assert "| a | b |" in cleaned
    assert "\n" in cleaned  # structure preserved, not collapsed to spaces


def test_chunk_metadata_has_page_and_table_flags():
    p = DocumentProcessor(chunk_size=200, chunk_overlap=40)
    chunks = p._create_chunks("[Page 3]\n| x | y |\nhello world", "d1", "f.pdf")
    assert chunks
    assert chunks[0].metadata["page_no"] == 3
    assert chunks[0].metadata["has_table"] is True


def test_exact_term_extraction():
    terms = extract_exact_terms('Find invoice INV-2024-001 and "refund window" NASA')
    joined = " ".join(terms)
    assert "INV-2024-001" in joined
    assert "refund window" in joined
    assert "NASA" in joined


def test_normalize_and_tokenize():
    assert normalize_query("  Hello   WORLD ") == "hello world"
    assert "hello" in tokenize("Hello World 123")


def _fake_vector_store(docs):
    class Fake:
        def search(self, query, top_k=5):
            # Simulate dense ranking the WRONG chunk first (semantic miss)
            out = []
            for i, d in enumerate(docs):
                out.append({
                    "id": f"d_{i}",
                    "content": d,
                    "metadata": {"doc_id": "d", "chunk_index": i},
                    "distance": 0.9 - i * 0.01,
                    "score": 0.1 + i * 0.01,  # all below threshold
                })
            # Reverse so exact chunk is last in dense ranking
            return list(reversed(out))[:top_k]
        def get_all_documents(self):
            return {"ids": [], "documents": [], "metadatas": []}
    return Fake()


def test_hybrid_rrf_surfaces_exact_term_despite_low_dense():
    from app.services.hybrid_store import HybridStore
    import tempfile

    docs = [
        "the company has a generous vacation policy for everyone",
        "invoice INV-2024-001 total $500 due next week | item | price |",
    ]

    class FakeChunk:
        def __init__(self, content, idx):
            self.content = content
            self.chunk_index = idx
            self.metadata = {"chunk_index": idx}

    with tempfile.TemporaryDirectory() as td:
        hs = HybridStore(persist_path=td, rrf_k=60)
        hs.add_document("d", [FakeChunk(docs[0], 0), FakeChunk(docs[1], 1)])
        fake_vs = _fake_vector_store(docs)
        # Align fake dense ids with hybrid ids for fusion
        fake_vs.search = lambda q, top_k=5: [
            {"id": "d_0", "content": docs[0],
             "metadata": {"doc_id": "d", "chunk_index": 0},
             "distance": 0.2, "score": 0.2},
            {"id": "d_1", "content": docs[1],
             "metadata": {"doc_id": "d", "chunk_index": 1},
             "distance": 0.8, "score": 0.1},
        ][:top_k]
        results = hs.hybrid_search("INV-2024-001", fake_vs, top_k=2)
        assert results
        # Exact-term pin-to-top must win despite lower dense score
        assert "INV-2024-001" in results[0]["content"]
        assert results[0]["exact_match"] is True
