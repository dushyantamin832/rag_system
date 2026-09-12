# RAG System Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              RAG DOCUMENT ASSISTANT                          │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────┐         ┌─────────────────────┐         ┌─────────────┐
│   REACT FRONTEND    │◄───────►│   FASTAPI BACKEND   │◄───────►│  CHROMADB   │
│   (Port 3000)       │  HTTP   │   (Port 8000)       │  gRPC   │  (Vectors)  │
└─────────────────────┘         └─────────────────────┘         └─────────────┘
                                         │
                                         ▼
                              ┌─────────────────────┐
                              │  DOCUMENT PROCESSOR │
                              │  • PDF Parser       │
                              │  • DOCX Parser      │
                              │  • Text Chunker     │
                              └─────────────────────┘
                                         │
                                         ▼
                              ┌─────────────────────┐
                              │   EMBEDDING MODEL   │
                              │  • OpenAI Ada-002   │
                              │  • Local (fallback) │
                              └─────────────────────┘
                                         │
                                         ▼
                              ┌─────────────────────┐
                              │   LANGUAGE MODEL    │
                              │  • GPT-3.5/4        │
                              │  • Local LLM (opt)  │
                              └─────────────────────┘
```

## Data Flow

### Document Ingestion Flow

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  Upload  │───►│  Extract │───►│  Chunk   │───►│  Embed   │───►│  Store   │
│  File    │    │  Text    │    │  Text    │    │  Chunks  │    │  Vectors │
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
     │               │               │               │               │
   PDF/DOCX      PyPDF/Docx      Recursive      OpenAI/Local    ChromaDB
   TXT/MD         Parser         Character      Embeddings      Collection
                                  Splitter
```

### Chat Query Flow (strictly docs-only)

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  User    │───►│ Classify │───►│  Embed   │───►│  Search  │───►│ Generate │
│  Query   │    │ intent   │    │  Query   │    │  Vectors │    │ or Refuse│
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
                     │               │               │               │
                 smalltalk →     Same as        Similarity      top_score >=
                 friendly      documents      Search (top_k=3)  threshold →
                 1-2 lines,                       │             grounded answer
                 no retrieval                  below →         with cites;
                 no sources                instant refusal:    else exactly
                                 "I couldn't find that in your documents."
                                 (no LLM call, no general knowledge)
```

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

### 3. Vector Database (ChromaDB)

**Responsibilities:**
- Store document embeddings
- Perform similarity search
- Metadata filtering
- Persistence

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
    "total_chunks": 10
  }
}
```

### 4. Document Processor

**Supported Formats:**
- PDF (PyPDF)
- DOCX (python-docx)
- TXT/Markdown (plain text)

**Chunking Strategy:**
- Recursive character splitter
- Chunk size: 1000 characters
- Overlap: 200 characters
- Preserves paragraph boundaries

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
| Query Response | < 3s | ~2s |
| Embedding Time | < 1s | ~0.5s |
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