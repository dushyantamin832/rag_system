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

### Chat Query Flow

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  User    │───►│  Embed   │───►│  Search  │───►│  Build   │───►│ Generate │
│  Query   │    │  Query   │    │  Vectors │    │  Context │    │ Response │
└──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
                     │               │               │               │
                  Same as        Similarity      Top-K docs      LLM with
                  documents      Search          + metadata      context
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

**Primary:** OpenAI text-embedding-ada-002
- 1536 dimensions
- High quality
- Requires API key

**Fallback:** all-MiniLM-L6-v2 (local)
- 384 dimensions
- No API required
- Runs on CPU

### 6. Language Models

**Primary:** OpenAI GPT-3.5-turbo
- Fast and cost-effective
- Good for most use cases

**Alternative:** GPT-4
- Higher quality
- More expensive

**Local Option:** Ollama (llama2, mistral)
- Free to use
- Requires GPU for good performance
- Privacy-preserving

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

### Local Development
```bash
docker-compose up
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