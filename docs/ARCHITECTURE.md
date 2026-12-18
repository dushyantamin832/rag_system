# RAG System Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              RAG DOCUMENT ASSISTANT                          │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────┐         ┌─────────────────────┐         ┌─────────────┐
│   REACT FRONTEND    │◄───────►│   FASTAPI BACKEND   │◄───────►│  CHROMADB   │
│   (Port 3000)       │  HTTP   │   (Port 8000)       │  cosine │  (Dense)    │
└─────────────────────┘         └─────────────────────┘         └─────────────┘
                                          │         ┌─────────────────────┐
                                          │         │ BM25 SPARSE INDEX   │
                                          │         │ (bm25.pkl, local)   │
                                          │         └─────────────────────┘
                                          ▼
                               ┌─────────────────────┐
                               │ HYBRID RETRIEVER    │
                               │ • Dense top-20      │
                               │ • BM25 top-20       │
                               │ • RRF re-rank (K=60)│
                               │ • Exact-term boost  │
                               └─────────────────────┘
                                          │
                                          ▼
                               ┌─────────────────────┐
                               │ DOCUMENT PROCESSOR  │
                               │ • PDF (pymupdf)     │
                               │ • DOCX / TXT / MD   │
                               │ • Table-aware 600/120│
                               └─────────────────────┘
                                          │
                                          ▼
                               ┌─────────────────────┐
                               │   MODELS (local)    │
                               │  • nomic-embed-text │
                               │  • phi4-mini:3.8b   │
                               │  (Ollama, no paid)  │
                               └─────────────────────┘
```

## Data Flow

### Document Ingestion Flow

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  Upload  │───►│  Extract │───►│  Chunk   │───►│  Embed   │───►│  Store   │
│  File    │    │  Text    │    │  Text    │    │  + BM25  │    │  Dual    │
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
     │               │               │               │               │
   PDF/DOCX      pymupdf/docx    Table-aware     nomic-embed    ChromaDB
   TXT/MD        +[Page N]       600/120         +BM25 tokens   +bm25.pkl
                 markers         atomic tables   (local)
```

### Chat Query Flow (hybrid + RRF re-rank, strictly docs-only)

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  User    │───►│ Classify │───►│  Hybrid  │───►│   RRF    │───►│ Generate │
│  Query   │    │ intent   │    │ Retrieve │    │ Re-rank  │    │ or Refuse│
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
                     │               │               │               │
                 smalltalk →    Dense top-20    1/(60+rank)     lexical hit
                 friendly       BM25 top-20     exact-term      bypasses dense
                 no retrieval   exact pin       pin-to-top      threshold (0.3);
                 no sources     (codes/IDs)     → top-5         else refusal
                                                 +parent ctx    (no LLM call)
```

Re-rank detail: `hybrid_store.py::hybrid_search` fuses both branches with
Reciprocal Rank Fusion (`fused += 1/(RRF_K + rank)`), then sorts with
verbatim exact-match (`CODE-123`, `"quoted"`, ACRONYM) pinned first.
Logs per hit: `dense_rank, bm25_rank, fused_score, exact_match`.
No paid reranker (Cohere/Jina) and no torch cross-encoder — BM25+RRF only
per deployment constraint (<1000 chunks, CPU-only, zero cost).

## Component Details

### 1. Frontend (React + TypeScript + Tailwind)

**Responsibilities:**
- User interface for chat
- Document upload and management
- Real-time message display
- Source attribution visualization

**Key Components:**
- `app/App.tsx`: three-column shell (sidebar, work area, right rail), routes, shared chat and document state; `app/Sidebar.tsx` navigation and documents; `app/BookIntro.tsx` first-load intro
- `features/chat`: the conversation (no passages)
- `features/documents`: upload, progress, delete
- `features/dashboard`: KPIs, graphs, request table, per-request dialog with passages (`GET /metrics/requests/{id}`), vote + reset (lazy chunk)
- `hooks/useChat`: SSE streaming with blocking fallback; `hooks/useDocuments`: ingestion polling
- Router: `react-router-dom` `BrowserRouter`; nginx SPA fallback serves `index.html` for all routes with `no-store` entry-point caching

### 2. Backend (FastAPI + Python)

**Responsibilities:**
- REST API endpoints
- Document processing orchestration
- RAG pipeline execution
- Session management

**Key Modules:**
- `api/routes/*`: endpoints, guardrail gates, ingestion scan; `api/deps.py`: service singletons
- `document_processor.py`: File parsing and table-aware chunking
- `vector_store.py`: ChromaDB integration
- `hybrid_store.py`: BM25 index + RRF fusion re-rank
- `query_prep.py`: Query normalization + exact-term extraction
- `guardrails.py`: Input/ingestion/output safety gates + locked refusal copy
- `evaluator.py`: Instant proxy scores + async local-LLM judge
- `metrics_store.py`: JSONL metrics log + KPI aggregates
- `rag_engine.py`: LLM interaction and context building

### 3. Vector Database (ChromaDB) + Sparse Index (BM25)

**Responsibilities:**
- ChromaDB: store document embeddings, cosine similarity search
- `bm25.pkl`: in-memory BM25 sparse index mirroring Chroma membership
- `hybrid_store.py`: dual-write add/delete/reset, RRF fusion re-rank
- Persistence: `volumes/chroma_db/` holds both Chroma files and `bm25.pkl`

**Schema:**
```json
{
  "id": "doc_id_chunk_index",
  "embedding": [0.1, 0.2, ...],
  "document": "chunk text content",
  "metadata": {
    "doc_id": "uuid",
    "filename": "document.pdf",
    "chunk_index": 0,
    "total_chunks": 10,
    "page_no": 3,
    "has_table": true,
    "extractor": "pymupdf",
    "trusted": true,
    "upload_date": "2026-09-13T...",
    "status": "processed"
  }
}
```

**Re-rank (RRF + exact-match, no paid service):**
- Retrieve `RETRIEVAL_K=20` dense + `20` sparse candidates
- Fuse: `fused_score = Σ 1/(RRF_K=60 + rank)` per branch
- Boost: verbatim `CODE-123` / `"quoted phrase"` / `ACRONYM` pinned first
- Return top `DEFAULT_TOP_K=5`; lexical hits bypass `SIMILARITY_THRESHOLD=0.3`
- Degrades to BM25-only when Ollama embeddings unreachable (tests/offline)

### 4. Document Processor

**Supported Formats:**
- PDF (pymupdf, flag-switchable to pypdf)
- DOCX (python-docx, tables joined with `|`)
- TXT/Markdown (plain text)

**Chunking Strategy (table-aware, exact-term safe):**
- Recursive character splitter, separators `["\n\n", "\n|", "\n", ". ", "| ", " ", ""]`
- Chunk size: 600 characters, overlap: 120 (was 1500/300 — too dilute)
- `_clean_text` preserves `\n`, `| tables`, `[Page N]` (no `\s+ → space` collapse)
- Per-chunk metadata: `page_no` (last `[Page N]` seen), `has_table` bool
- Tables/lists never split mid-row when possible; overlap keeps boundary entities

### 5. Embedding Models

**Primary (Mac Mini M4 default):** nomic-embed-text via native Ollama
- Runs on the Mac host with Metal acceleration
- Backend in Docker reaches it at `http://host.docker.internal:11434`
- Keeps query embedding fast; Docker Ollama is CPU-only and slower

**Fallback:** OpenAI text-embedding-ada-002 (requires API key)

### 6. Language Models

**Primary (Mac Mini M4 default):** phi4-mini:3.8b via native Ollama
- 3.8B instruction-tuned, 2.5GB, fast on Apple Silicon (requires Ollama >= 0.5.13)
- Strictly docs-only prompting: grounded answers with filename cites,
  otherwise exactly `"I couldn't find that in your documents."` (no LLM call on miss)
- Tuned for latency: `temperature=0`, `num_ctx=4096`, `num_predict=512`,
  `keep_alive=30m`, `top_k=5` post-RRF, context capped at `MAX_CONTEXT_LENGTH`, last 2 turns history
- Smalltalk (greetings, `hi i need help`, capabilities) answered briefly with no retrieval
- Doubles as the async accuracy judge (faithfulness/relevancy re-score, background task)

**Alternative:** OpenAI GPT-3.5/4 (requires API key)

**Opt-in Docker Ollama:** `docker compose --profile docker-ollama up -d` with
`OLLAMA_BASE_URL=http://ollama:11434` — CPU-only on Mac, slower; kept for parity.

### 7. Guardrails (`guardrails.py`, free/local only)

Three enforced layers (no tool-calling layer — the system has no tools):

- **Layer 1 — input** (`check_input`, runs on `/chat` + `/chat/stream` before retrieval). The text is first normalised (`normalize_for_scan`: NFKC, invisible characters removed, s p a c e d letters joined) so disguised attacks match. Order: rate limit (30/min per session and 60/min per client address) → prompt-injection patterns → identity questions (fixed VYAS answer, the model is never asked about itself) → PII → toxic words (whole words) → content-free off-topic rule (greetings, thanks and help are exempt). Blocks return a locked reply from `REFUSALS` (single place to reword) with `sources: []`. Requests are capped at 2000 characters; session ids at 128 safe characters.
- **Layer 2 — ingestion** (`scan_document_text`, runs per chunk in `process_document_task`): indirect-injection/malicious-markup scan on normalised text; infected chunks dropped, `trusted: true` stamped on survivors; whole doc quarantined when nothing trustworthy remains.
- **Prompting**: the system prompt names the assistant VYAS, forbids naming the model or vendor and discussing the rules, and marks document text as untrusted data. Excerpts go in the user turn inside a `<documents>` fence (fence tags stripped from the text), never with system authority. Greetings get fixed replies with no model call.
- **Layer 3 — output** (`check_output`, both routes, before the answer is shown, logged or kept in chat memory): answers that describe the model ("I am Phi…", "as an AI language model") are replaced by the identity reply; answers that echo the prompt are withheld; credentials and IDs (valid card numbers, SSN, Aadhaar, PAN, API keys and tokens, private keys, `password: …`) are masked as `[REDACTED]`. Business emails and phone numbers are kept. While streaming, the last 80 characters are held back so a secret split across chunks is masked before it is sent; a blocked answer is swapped out with a `replace` event.
- **Logging**: questions are PII-masked before they reach the metrics log; errors return a generic message and keep details in the server log.

### 8. Accuracy Evaluation (`evaluator.py` + `metrics_store.py`)

- **Instant proxy** (`proxy_scores`, <5ms, no model call): faithfulness (% answer sentences sharing a content token with context), relevancy (query↔answer overlap), precision (share of retrieved chunks contributing). Blended chip: `accuracy = 0.5·faith + 0.3·rel + 0.2·prec`.
- **Async judge** (`judge_answer` via local `phi4-mini`, 2–4s background task): re-scores faithfulness/relevancy; `metrics_store.refine()` writes scores back and recomputes accuracy with the same blend. Works on `/chat` (BackgroundTasks) and `/chat/stream` (post-stream task).
- **Store** (`metrics_store.py`): append-only `volumes/logs/metrics.jsonl` + 500-record in-memory ring. Endpoints: `/metrics/overview` (KPIs), `/metrics/requests`, `/metrics/timeseries`, `/guardrails/events`, `/metrics/feedback` (up/down/clear), `/metrics/reset` (metrics-only wipe).
- **Votes** are a quality record only — no retrieval/generation path reads them (feedback-loop tuning is a planned future phase, see USER_GUIDE).

## API Endpoints

```
GET    /              → API info
GET    /health        → Health check (includes hybrid index status)
GET    /stats         → System statistics

GET    /documents              → List all documents
GET    /documents/{id}/status  → Poll ingestion progress
POST   /documents/upload       → Upload new document
DELETE /documents/{id}         → Delete document (+ vectors + BM25 entries)

POST   /chat          → Chat with RAG (sync, returns accuracy_pct + request_id)
POST   /chat/stream   → Chat with RAG (stream, enriched done event)

GET    /metrics/overview    → Dashboard KPIs
GET    /metrics/requests    → Per-request log with accuracy
GET    /metrics/timeseries  → Accuracy/latency buckets for graphs
GET    /guardrails/events   → Blocked-request feed
POST   /metrics/feedback    → Vote up/down/clear
POST   /metrics/reset       → Wipe dashboard metrics (docs untouched)
```

## Security Considerations

1. **Guardrails enforced locally**: input gates, ingestion scan + quarantine, output guard (identity, prompt leak, secrets) — no paid APIs, no data leaves the box by default
2. **API Keys**: Stored in environment variables
3. **CORS**: limited to `CORS_ORIGINS` (local frontend by default); there is still no authentication
4. **File Upload**: Size limits and type validation
5. **Data Persistence**: Volumes for data retention (`documents/`, `chroma_db/`, `logs/metrics.jsonl`)
6. **No Authentication**: Chat, docs, and dashboard are all open — add auth for production use

## Scalability Considerations

### Current (Prototype)
- Single container deployment
- File-based ChromaDB
- In-memory session storage
- Synchronous processing

### Production Scale
- Kubernetes deployment
- Managed vector DB (Pinecone, Weaviate)
- Redis for sessions and caching
- Celery for async processing
- Load balancing

## Performance Metrics

| Metric | Target | Current |
|--------|--------|---------|
| Document Ingestion | < 30s | ~10s/10pages |
| Query Response | < 3s | ~2s (+~50ms BM25+RRF) |
| Embedding Time | < 1s | ~0.5s |
| Recall@5 (golden set) | > 0.85 | measured via `test_retrieval.py` |
| Concurrent Users | 100+ | 10 (limited) |

## Monitoring & Observability

### Health Checks
- `/health` endpoint
- Docker health checks
- Component status reporting

### Metrics to Track
- Document count
- Query latency
- Embedding time
- Error rates
- Storage usage

### Logging
- Structured JSON logging
- Request/response logging
- Error tracking
- Performance metrics

## Deployment Options

### Local Development (Mac Mini M4, default)

```bash
# 1. Native Ollama on the Mac host (Metal-accelerated)
brew install ollama
OLLAMA_KEEP_ALIVE=30m ollama serve &
ollama pull phi4-mini:3.8b && ollama pull nomic-embed-text

# 2. Backend + frontend in Docker (backend uses host Ollama)
docker compose up -d --build
```

### Docker Ollama fallback (CPU-only, slower)

```bash
OLLAMA_BASE_URL=http://ollama:11434 docker compose --profile docker-ollama up -d
```

### Production (Docker Swarm)
```bash
docker stack deploy -c docker-compose.yml rag-system
```

### Production (Kubernetes)
```bash
kubectl apply -f k8s/
```

### Cloud (AWS/GCP/Azure)
- ECS/EKS/AKS
- Managed databases
- Load balancers
- Auto-scaling groups

## Future Enhancements

1. **Multi-tenancy**: Separate collections per organization
2. **Authentication**: OAuth2, SSO integration
3. **Advanced Search**: Filters, faceted search
4. **Conversation Memory**: Long-term context
5. **Analytics**: Usage dashboards
6. **Integrations**: Slack, Teams, APIs
7. **Fine-tuning**: Custom embeddings
8. **Multi-modal**: Image and video support