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
- `ChatInterface`: Main chat window
- `DocumentUploader`: File upload with drag-drop
- `DocumentList`: Manage uploaded documents
- `StatsDashboard`: System metrics display

### 2. Backend (FastAPI + Python)

**Responsibilities:**
- REST API endpoints
- Document processing orchestration
- RAG pipeline execution
- Session management

**Key Modules:**
- `main.py`: API routes and middleware
- `document_processor.py`: File parsing and chunking
- `vector_store.py`: ChromaDB integration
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
  `keep_alive=30m`, `top_k=3`, context capped at `MAX_CONTEXT_LENGTH`, last 2 turns history
- Smalltalk (greetings, `hi i need help`, capabilities) answered briefly with no retrieval

**Alternative:** OpenAI GPT-3.5/4 (requires API key)

**Opt-in Docker Ollama:** `docker compose --profile docker-ollama up -d` with
`OLLAMA_BASE_URL=http://ollama:11434` — CPU-only on Mac, slower; kept for parity.

## API Endpoints

```
GET    /              → API info
GET    /health        → Health check
GET    /stats         → System statistics

GET    /documents              → List all documents
POST   /documents/upload       → Upload new document
DELETE /documents/{id}         → Delete document

POST   /chat          → Chat with RAG (sync)
POST   /chat/stream   → Chat with RAG (stream)
```

## Security Considerations

1. **API Keys**: Stored in environment variables
2. **CORS**: Configured for frontend origin
3. **File Upload**: Size limits and type validation
4. **Data Persistence**: Volumes for data retention
5. **No Authentication**: Add for production use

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