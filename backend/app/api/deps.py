"""Service singletons, built once and shared by the routers."""

from pathlib import Path

from ..core.config import settings
from ..core.logging import log
from ..services.document_processor import DocumentProcessor
from ..services.hybrid_store import HybridStore
from ..services.metrics_store import MetricsStore
from ..services.rag_engine import RAGEngine
from ..services.vector_store import VectorStore

doc_processor = DocumentProcessor(
    chunk_size=settings.CHUNK_SIZE,
    chunk_overlap=settings.CHUNK_OVERLAP,
    pdf_extractor=getattr(settings, "PDF_EXTRACTOR", "pymupdf"),
)
vector_store = VectorStore()
try:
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
