# 🤖 VYAS — A Knowledge Navigator

**VYAS** is a production-grade **Retrieval-Augmented Generation (RAG)** system: employees upload company documents (PDF/DOCX/TXT/MD) and chat with them through an AI interface with source citations, per-answer trust scores, and a live accuracy/security dashboard.

![RAG System Architecture](https://img.shields.io/badge/Architecture-RAG-blue)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-green)
![React](https://img.shields.io/badge/Frontend-React-blue)
![ChromaDB](https://img.shields.io/badge/VectorDB-ChromaDB-orange)
![Docker](https://img.shields.io/badge/Deployment-Docker-blue)

> **Note:** the live system lives in `rag-system/` — all commands run from there. Root `app/` is an unused scaffold (not part of the system).

## ✨ Features

- **📄 Document ingestion** — PDF/DOCX/TXT/MD with table-aware chunking (600/120)
- **🔍 Hybrid search** — dense vectors + BM25 fused with RRF re-rank; exact codes/IDs pin to top
- **💬 Docs-only chat** — grounded answers with filename cites; misses refuse instead of hallucinating; SSE streaming
- **🛡️ Guardrails** — prompt-injection, PII, toxicity, off-topic gates; ingestion scan with quarantine; all local, no paid APIs
- **📊 Accuracy dashboard** (`/dashboard`) — per-answer scores, KPI graphs, request log, guardrail feed, votes
- **🐳 Dockerized** — backend :8000, frontend :3000, Ollama for local models

## 🚀 Quick Start

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) + Docker Compose
- [Ollama](https://ollama.com/) installed natively (Metal-accelerated on Mac). No API keys needed.

### Run it

```bash
cd rag-system

# Pull models once
ollama pull phi4-mini:3.8b
ollama pull nomic-embed-text

# Build + start
docker compose up -d --build
```

### Open it

| Service | URL |
|---|---|
| VYAS chat | http://localhost:3000 |
| Dashboard | http://localhost:3000/dashboard |
| API docs | http://localhost:8000/docs |

Upload `rag-system/sample-documents/company-handbook.md`, ask *"What are the company benefits?"*, then check your accuracy score on the dashboard.

## 📁 Layout

```
rag-system/
├── backend/app/        # FastAPI: main.py, config.py, services/ (9 modules), tests/ (3 suites)
├── frontend/src/       # ChatView + pages/Dashboard.tsx + hooks/useTheme.ts
├── USER_GUIDE.md       # Non-technical user manual
├── TROUBLESHOOTING.md  # Symptom → cause → fix
├── ARCHITECTURE.md     # Design + data flows
├── QUICKSTART.md       # 5-minute setup
├── docker-compose.yml  # backend:8000, frontend:3000
└── Makefile            # make up/down/test/logs/health/stats/shell/reset/backup
```

## 📖 Docs

- Non-technical help: [rag-system/USER_GUIDE.md](rag-system/USER_GUIDE.md)
- Problem → fix: [rag-system/TROUBLESHOOTING.md](rag-system/TROUBLESHOOTING.md)
- Full technical reference: [rag-system/README.md](rag-system/README.md)
- Architecture: [rag-system/ARCHITECTURE.md](rag-system/ARCHITECTURE.md)

## 🧪 Tests

```bash
cd rag-system
docker exec rag-backend python -m pytest app/tests/ -v   # 24 tests
cd frontend && npx tsc -b                                 # must pass before building frontend
```

## 🔒 Notes for production

- No authentication is implemented — add it before exposing beyond trusted users.
- CORS is wide open; sessions and rate limits are in-memory (single-worker assumptions).
- Back up `rag-system/volumes/` (documents, vectors, `metrics.jsonl`).
