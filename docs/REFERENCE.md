# 🤖 VYAS — A Knowledge Navigator

A production-grade **Retrieval-Augmented Generation (RAG)** system for company business documents. Employees chat with AI about company documents; every answer carries source citations and a trust score, and all quality data is visible on a live dashboard.

![RAG System Architecture](https://img.shields.io/badge/Architecture-RAG-blue)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-green)
![React](https://img.shields.io/badge/Frontend-React-blue)
![ChromaDB](https://img.shields.io/badge/VectorDB-ChromaDB-orange)
![Docker](https://img.shields.io/badge/Deployment-Docker-blue)

## ✨ Features

- **📄 Document Ingestion**: Upload PDF, DOCX, TXT, and Markdown files (table-aware chunking)
- **🔍 Hybrid Search**: Dense vectors + BM25 keyword search fused with RRF re-rank — exact codes/IDs are found
- **💬 AI Chatbot**: Natural language Q&A over your documents, strictly docs-only
- **🛡️ Guardrails**: Prompt-injection, PII, toxicity, and off-topic input gates; indirect-injection scan at ingestion
- **📊 Accuracy Dashboard**: Per-answer trust scores, KPI graphs, request log, guardrail feed (`/dashboard`)
- **🐳 Dockerized**: Easy deployment with Docker Compose
- **📊 Real-time Stats**: Monitor document count, chunks, and storage
- **🔐 Source Attribution**: See which documents were used for each answer
- **⚡ Streaming Responses**: Real-time chat experience
- **🎯 Session Management**: Maintain conversation context

## 🏗️ Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   React Frontend │────▶│  FastAPI Backend │────▶│   ChromaDB      │
│   (Port 3000)   │     │   (Port 8000)    │     │  (Vector Store) │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                │
                                ▼
                         ┌─────────────────┐
                         │  Document       │
                         │  Processor      │
                         │  (PDF/DOCX/TXT) │
                         └─────────────────┘
                                │
                                ▼
                         ┌─────────────────┐
                         │  Native Ollama  │
                         │  on Mac Mini M4 │
                         │  phi4-mini:3.8b │
                         │  + nomic-embed  │
                         └─────────────────┘
```

Strictly docs-only: grounded answers cite filenames; misses return exactly
`"I couldn't find that in your documents."` (no general-knowledge fallback).
Greetings / `hi i need help` get a brief friendly reply with no retrieval.

## 🚀 Quick Start

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) (v20.10+)
- [Docker Compose](https://docs.docker.com/compose/install/) (v2.0+)
- [Ollama](https://ollama.com/) >= 0.5.13 installed **natively on the Mac** (Metal-accelerated; Docker Ollama is CPU-only and slower)
- OpenAI API Key (optional fallback only; default is local Ollama)

### 1. Clone and Setup

```bash
# Clone the repository
git clone <your-repo-url>
cd rag-system

# Copy environment file
cp .env.example .env
```

### 2. Start native Ollama on the Mac host (Metal, fastest)

```bash
brew install ollama
OLLAMA_KEEP_ALIVE=30m ollama serve &
ollama pull phi4-mini:3.8b
ollama pull nomic-embed-text
```

Backend in Docker reaches host Ollama via `http://host.docker.internal:11434`
(already the default `OLLAMA_BASE_URL` in `docker-compose.yml`).

### 3. Start the Application

```bash
# Build and start all services
docker-compose up -d --build
```

### 4. Access the Application

- **Frontend**: http://localhost:3000 (VYAS chat)
- **Dashboard**: http://localhost:3000/dashboard (accuracy + guardrails)
- **Backend API**: http://localhost:8000
- **API Documentation**: http://localhost:8000/docs

## 📁 Project Structure

```
rag-system/
├── backend/                 # FastAPI Backend
│   ├── app/
│   │   ├── main.py         # FastAPI application + metrics endpoints
│   │   ├── config.py       # Configuration settings
│   │   └── services/
│   │       ├── document_processor.py  # Document parsing, table-aware chunking
│   │       ├── vector_store.py        # ChromaDB integration
│   │       ├── hybrid_store.py        # BM25 index + RRF fusion re-rank
│   │       ├── query_prep.py          # Normalize + exact-term extraction
│   │       ├── guardrails.py          # Input/ingestion/output safety gates
│   │       ├── evaluator.py           # Proxy scores + local-LLM judge
│   │       ├── metrics_store.py       # JSONL metrics log + aggregates
│   │       └── rag_engine.py          # RAG logic
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/               # React Frontend
│   ├── src/
│   │   ├── App.tsx        # Chat view + router shell
│   │   ├── pages/Dashboard.tsx  # Accuracy/security dashboard
│   │   ├── hooks/useTheme.ts    # Shared dark-mode state
│   │   └── App.css        # Styles
│   ├── package.json
│   ├── Dockerfile
│   └── nginx.conf
├── volumes/               # Persistent data
│   ├── chroma_db/        # Vector database + bm25.pkl
│   ├── documents/        # Uploaded files
│   └── logs/             # app.log + metrics.jsonl
├── USER_GUIDE.md         # Non-technical user manual
├── TROUBLESHOOTING.md    # Symptom → cause → fix
├── docker-compose.yml    # Docker orchestration
├── .env.example          # Environment template
└── README.md            # This file
```

## 📖 Usage Guide

### Uploading Documents

1. Navigate to the **Upload Document** section
2. Click to select a file (PDF, DOCX, TXT, or MD)
3. Click **Upload** to process the document
4. The document will be chunked and embedded automatically

### Chatting with Documents

1. Type your question in the chat input
2. Press Enter or click the Send button
3. The AI will retrieve relevant documents and generate an answer
4. Click on **sources** to see which documents were used

### Managing Documents

- View all uploaded documents in the sidebar
- See chunk count and upload date for each document
- Delete documents by clicking the trash icon
- Monitor storage usage in the stats cards

## 🔧 Configuration Options

### Using OpenAI (optional fallback)

```env
OPENAI_API_KEY=sk-your-key
OPENAI_MODEL=gpt-3.5-turbo
OPENAI_EMBEDDING_MODEL=text-embedding-ada-002
```

### Using Local Models — native Ollama on Mac Mini M4 (default)

```env
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_LLM_MODEL=phi4-mini:3.8b
OLLAMA_EMBEDDING_MODEL=nomic-embed-text
OLLAMA_KEEP_ALIVE=30m
```

Docker Ollama fallback (CPU-only, slower): `docker compose --profile docker-ollama up -d`
with `OLLAMA_BASE_URL=http://ollama:11434`.

### Customizing Chunking

Chunking is table-aware (newlines, pipe-tables, and `[Page N]` markers preserved). Tune in `.env`:
```env
CHUNK_SIZE=600           # Characters per chunk (600 recommended for precise retrieval)
CHUNK_OVERLAP=120        # Overlap between chunks
RETRIEVAL_K=20           # Candidates per branch before RRF fusion
RRF_K=60                 # RRF constant for hybrid re-rank
```

> ⚠️ Changing chunking requires re-uploading documents (vectors are not re-chunked in place).

## 🛠️ Development

### Running Backend Locally

```bash
cd backend
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### Running Frontend Locally

```bash
cd frontend
npm install
npm run dev
```

### API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | API info |
| `/health` | GET | Health check |
| `/documents` | GET | List all documents |
| `/documents/upload` | POST | Upload new document |
| `/documents/{id}` | DELETE | Delete document |
| `/chat` | POST | Chat with RAG (returns `accuracy_pct` + `request_id`) |
| `/chat/stream` | POST | Stream chat responses (SSE, enriched `done` event) |
| `/stats` | GET | System statistics |
| `/metrics/overview` | GET | Dashboard KPIs |
| `/metrics/requests` | GET | Per-request log with accuracy |
| `/metrics/timeseries` | GET | Accuracy/latency buckets for graphs |
| `/guardrails/events` | GET | Blocked-request feed |
| `/metrics/feedback` | POST | Vote up/down/clear on a response |
| `/metrics/reset` | POST | Wipe dashboard metrics (docs untouched) |

## 🧪 Testing

```bash
# Test backend
cd backend
pytest

# Test API endpoints
curl http://localhost:8000/health

# Upload test document
curl -X POST -F "file=@test.pdf" http://localhost:8000/documents/upload

# Test chat
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"query": "What is this document about?", "top_k": 3}' \
  http://localhost:8000/chat
```

## 📊 Performance Considerations

- **LLM**: `phi4-mini:3.8b` (3.8B) via native Metal Ollama is ~3-5x faster than 7B models on the M4; Docker Ollama is CPU-only — avoid it on Mac
- **Misses are instant**: below-threshold queries return the docs-only refusal with no LLM call
- **Chunk Size**: 600/120 table-aware chunks balance exact-term precision and context
- **Top-K**: default `5` after RRF fusion of 20+20 candidates; context capped at `MAX_CONTEXT_LENGTH=4000`, last 2 turns history
- **Accuracy scoring**: instant heuristic proxy on every reply, refined async by a local-LLM judge (no paid APIs)
- **Keep-alive**: `OLLAMA_KEEP_ALIVE=30m` avoids cold model reload per chat
- **Vector DB**: ChromaDB is suitable for prototypes; consider Pinecone/Milvus for scale

## 🔒 Security Notes

- Three guardrail layers enforced locally (no paid APIs): input gates (prompt-injection, PII, toxicity, off-topic, rate limits), ingestion indirect-injection scan with chunk quarantine, output PII redaction
- PII is masked (`[REDACTED]`) before anything is logged; see `backend/app/services/guardrails.py` for the locked refusal copy
- Store API keys in `.env` file (never commit)
- Use HTTPS in production
- No authentication is implemented — add it before exposing the app or dashboard beyond trusted users
- Set up proper CORS policies (currently wide open)
- Regular backups of `volumes/` directory (documents, vectors, `metrics.jsonl`)

## 🚀 Production Deployment

### Scaling Considerations

1. **Vector Database**: Migrate to Pinecone, Weaviate, or Milvus
2. **Caching**: Add Redis for session storage
3. **Queue**: Use Celery + Redis for document processing
4. **Monitoring**: Add Prometheus/Grafana for metrics
5. **Logging**: Centralized logging with ELK stack

### Cloud Deployment

```bash
# Build for production
docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# Or deploy to Kubernetes
kubectl apply -f k8s/
```

## 🐛 Troubleshooting

Full symptom → cause → fix reference: [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
Non-technical manual: [USER_GUIDE.md](USER_GUIDE.md).

### Common Issues

**Backend won't start**
```bash
# Check logs
docker-compose logs backend

# Verify environment variables
cat .env
```

**Documents not processing**
```bash
# Check supported formats
# Ensure file size < 50MB
# Check backend logs for errors
```

**Slow responses**
```bash
# Prefer native Metal Ollama (phi4-mini:3.8b) over Docker Ollama on Mac
ollama list  # must show phi4-mini:3.8b + nomic-embed-text
# Check per-stage timing in backend logs: retrieval vs llm_time vs top_score
docker-compose logs backend | grep -E "retrieval|llm_time"
# Reduce top_k (default 3) or MAX_CONTEXT_LENGTH for faster prefill
```

### Getting Help

- Check API docs: http://localhost:8000/docs
- Review logs: `docker-compose logs -f`
- Open an issue on GitHub

## 📈 Future Enhancements

- [ ] Multi-user authentication
- [ ] Document versioning
- [ ] Advanced search filters
- [ ] Conversation history
- [ ] Export chat logs
- [ ] Multi-language support
- [ ] Image/document preview
- [ ] Slack/Teams integration

## 📄 License

MIT License - feel free to use for your own projects!

## 🙏 Acknowledgments

- [LangChain](https://langchain.com/) for RAG framework
- [ChromaDB](https://chromadb.dev/) for vector storage
- [FastAPI](https://fastapi.tiangolo.com/) for backend
- [shadcn/ui](https://ui.shadcn.com/) for UI components

---

**Built with ❤️ for making company knowledge accessible**

| Situation         | Command                        |
| ----------------- | ------------------------------ |
| First time        | `docker-compose up -d --build` |
| Restart app       | `docker-compose up -d`         |
| After `stop`      | `docker-compose start`         |
| After code change | `docker-compose up -d --build` |
| View logs         | `docker-compose logs -f`       |
<!-- docker exec -it rag-ollama ollama pull mistral
docker exec -it rag-ollama ollama pull nomic-embed-text -->