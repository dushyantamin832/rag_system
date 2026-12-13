"""Hybrid retrieval: in-memory BM25 sparse index + RRF fusion with dense results.

Design for <1000 chunks, no paid services, no torch:
- Dense branch: ChromaDB cosine via nomic-embed-text (existing VectorStore).
- Sparse branch: rank-bm25 (or pure-python overlap fallback if not installed).
- Re-rank: Reciprocal Rank Fusion score = sum 1/(RRF_K + rank),
  plus exact-term pin-to-top boost for codes/IDs/quoted phrases.
- Persistence: pickle corpus alongside ChromaDB so restarts keep the index.

Graceful degradation: if dense embeddings are unreachable (Ollama down,
tests without services), hybrid falls back to BM25-only instead of 500ing.
"""

import pickle
import re
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..core.logging import log
from .query_prep import extract_exact_terms, tokenize

try:
    from rank_bm25 import BM25Okapi  # type: ignore
    _HAS_BM25 = True
except Exception:  # pragma: no cover - fallback path
    BM25Okapi = None  # type: ignore
    _HAS_BM25 = False


class HybridStore:
    """Mirrors Chroma doc membership with a sparse BM25 index."""

    def __init__(self, persist_path: Optional[str] = None, rrf_k: int = 60):
        from ..core.config import settings  # local import to avoid cycles

        base = Path(persist_path or settings.CHROMA_DB_PATH) / "bm25.pkl"
        self.persist_path = base
        self.rrf_k = rrf_k or settings.RRF_K
        self.ids: List[str] = []
        self.documents: List[str] = []
        self.metadatas: List[Dict[str, Any]] = []
        self._bm25: Any = None
        self._lock = threading.RLock()
        self._load()

    # -- persistence -----------------------------------------------------
    def _load(self) -> None:
        try:
            if self.persist_path.exists():
                with open(self.persist_path, "rb") as f:
                    data = pickle.load(f)
                self.ids = data.get("ids", [])
                self.documents = data.get("documents", [])
                self.metadatas = data.get("metadatas", [])
                self._rebuild_bm25()
                log.info(f"BM25 index loaded: {len(self.ids)} docs")
        except Exception as e:
            log.error(f"BM25 load failed, starting empty: {e}")

    def _save(self) -> None:
        try:
            self.persist_path.parent.mkdir(parents=True, exist_ok=True)
            with open(self.persist_path, "wb") as f:
                pickle.dump(
                    {"ids": self.ids, "documents": self.documents,
                     "metadatas": self.metadatas}, f,
                )
        except Exception as e:
            log.error(f"BM25 save failed: {e}")

    def _rebuild_bm25(self) -> None:
        if _HAS_BM25 and self.documents:
            self._bm25 = BM25Okapi([tokenize(d) for d in self.documents])
        else:
            self._bm25 = None

    # -- writes (mirror VectorStore) --------------------------------------
    def add_document(self, doc_id: str, chunks: List[Any]) -> None:
        with self._lock:
            for chunk in chunks:
                content = getattr(chunk, "content", str(chunk))
                metadata = dict(getattr(chunk, "metadata", {}) or {})
                metadata.setdefault("doc_id", doc_id)
                self.ids.append(f"{doc_id}_{getattr(chunk, 'chunk_index', len(self.ids))}")
                self.documents.append(content)
                self.metadatas.append(metadata)
            self._rebuild_bm25()
            self._save()

    def delete_document(self, doc_id: str) -> None:
        with self._lock:
            keep = [i for i, m in enumerate(self.metadatas)
                    if m.get("doc_id") != doc_id]
            self.ids = [self.ids[i] for i in keep]
            self.documents = [self.documents[i] for i in keep]
            self.metadatas = [self.metadatas[i] for i in keep]
            self._rebuild_bm25()
            self._save()

    def reset(self) -> None:
        self.ids, self.documents, self.metadatas, self._bm25 = [], [], [], None
        try:
            if self.persist_path.exists():
                self.persist_path.unlink()
        except Exception:
            pass

    def rebuild_from_vectors(self, vector_store: Any) -> None:
        """Cold-start: pull all docs from Chroma into BM25 (best-effort)."""
        try:
            data = vector_store.get_all_documents()
            self.ids = list(data.get("ids", []))
            self.documents = list(data.get("documents", []))
            self.metadatas = list(data.get("metadatas", []))
            self._rebuild_bm25()
            self._save()
            log.info(f"BM25 rebuilt from vectors: {len(self.ids)} chunks")
        except Exception as e:
            log.error(f"BM25 rebuild failed: {e}")

    def health_check(self) -> str:
        backend = "rank-bm25" if _HAS_BM25 else "overlap-fallback"
        return f"healthy ({len(self.ids)} chunks, {backend})"

    # -- reads --------------------------------------------------------------
    def sparse_search(self, query: str, k: int = 20) -> List[Dict[str, Any]]:
        """BM25 top-k with rank + score. Falls back to token overlap."""
        if not self.documents:
            return []
        qtokens = tokenize(query)
        if not qtokens:
            return []
        if self._bm25 is not None:
            scores = self._bm25.get_scores(qtokens)
            ranked = sorted(range(len(scores)), key=lambda i: scores[i],
                            reverse=True)[:k]
            return [{"rank": r + 1, "index": i,
                     "bm25_score": float(scores[i])}
                    for r, i in enumerate(ranked) if scores[i] > 0]
        # Pure-python fallback: token-overlap count
        qset = set(qtokens)
        scored = []
        for i, doc in enumerate(self.documents):
            overlap = len(qset & set(tokenize(doc)))
            if overlap:
                scored.append((overlap, i))
        scored.sort(reverse=True)
        return [{"rank": r + 1, "index": i, "bm25_score": float(s)}
                for r, (s, i) in enumerate(scored[:k])]

    def hybrid_search(
        self,
        query: str,
        vector_store: Any,
        top_k: int = 5,
        k_dense: int = 20,
        k_sparse: int = 20,
    ) -> List[Dict[str, Any]]:
        """Fuse dense + sparse via RRF with exact-term boost.

        Returns VectorStore-shaped dicts ({id, content, metadata, score,
        ...}) sorted by fused_score desc. Never raises on dense failure —
        degrades to BM25-only.
        """
        exact_terms = extract_exact_terms(query)

        # 1. Dense branch (best-effort — Ollama may be down in tests).
        dense: List[Dict[str, Any]] = []
        try:
            dense = vector_store.search(query, top_k=k_dense)
        except Exception as e:
            log.error(f"dense branch failed, BM25-only fallback: {e}")

        # 2. Sparse branch (always local, always available). Hits and their
        # rows are read under one lock so a concurrent write can't misalign them.
        with self._lock:
            sparse = [
                {**s, "id": self.ids[s["index"]],
                 "content": self.documents[s["index"]],
                 "metadata": self.metadatas[s["index"]]}
                for s in self.sparse_search(query, k=k_sparse)
            ]

        # 3. RRF fusion over chunk-id keys.
        fused: Dict[str, Dict[str, Any]] = {}

        def _add(key: str, base: Dict[str, Any], rank: int, branch: str):
            entry = fused.setdefault(key, {**base, "dense_rank": None,
                                           "bm25_rank": None,
                                           "fused_score": 0.0})
            entry["fused_score"] += 1.0 / (self.rrf_k + rank)
            if branch == "dense":
                entry["dense_rank"] = rank
                entry.setdefault("content", base.get("content", ""))
                entry.setdefault("metadata", base.get("metadata", {}))
                entry["score"] = base.get("score", 0)
            else:
                entry["bm25_rank"] = rank
                entry["bm25_score"] = base.get("bm25_score", 0.0)

        for r, d in enumerate(dense, 1):
            key = d.get("id") or f"{d.get('metadata', {}).get('doc_id')}_{d.get('metadata', {}).get('chunk_index')}"
            _add(key, {**d, "id": key}, r, "dense")

        for s in sparse:
            # Merges ranks when dense already produced this chunk id.
            base = {"id": s["id"], "content": s["content"], "metadata": s["metadata"],
                    "score": 0.0, "bm25_score": s["bm25_score"]}
            _add(s["id"], base, s["rank"], "sparse")

        if not fused:
            return []

        # 4. Exact-term pin-to-top: verbatim code/ID/phrase match wins.
        def _has_exact(entry: Dict[str, Any]) -> bool:
            text = (entry.get("content") or "").lower()
            return any(t.lower() in text for t in exact_terms)

        ranked = sorted(fused.values(),
                        key=lambda e: (bool(_has_exact(e)), e["fused_score"]),
                        reverse=True)
        # Flag so rag_engine can log why a low-dense hit surfaced.
        for e in ranked:
            e["exact_match"] = _has_exact(e)
        return ranked[:top_k]
