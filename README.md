# 🤖 VYAS — A Knowledge Navigator

**VYAS** is a production-grade **Retrieval-Augmented Generation (RAG)** system: employees upload company documents (PDF/DOCX/TXT/MD) and chat with them through an AI interface with source citations, per-answer groundedness scores, and a live quality/security dashboard.

![RAG System Architecture](https://img.shields.io/badge/Architecture-RAG-blue)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-green)
![React](https://img.shields.io/badge/Frontend-React-blue)
![ChromaDB](https://img.shields.io/badge/VectorDB-ChromaDB-orange)
![Docker](https://img.shields.io/badge/Deployment-Docker-blue)

## ✨ Features

- **📄 Document ingestion** — PDF/DOCX/TXT/MD with table-aware chunking (600/120)
- **🔍 Hybrid search** — dense vectors + BM25 fused with RRF re-rank; exact codes/IDs pin to top
- **💬 Docs-only chat** — grounded answers with filename cites; misses refuse instead of hallucinating; SSE streaming
- **🛡️ Guardrails** — prompt-injection, PII, toxicity, off-topic gates; ingestion scan with quarantine; all local, no paid APIs
- **📊 Quality dashboard** (`/dashboard`) — per-answer scores, KPI graphs, request log, guardrail feed, votes
- **🐳 Dockerized** — backend :8000, frontend :3000, Ollama for local models

## 🚀 Quick Start

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) + Docker Compose
- [Ollama](https://ollama.com/) installed natively (Metal-accelerated on Mac). No API keys needed.

### Run it

```bash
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

Upload `sample-documents/company-handbook.md`, ask *"What are the company benefits?"*, then check your groundedness score on the dashboard.

## 📁 Layout

```
.
├── backend/app/
│   ├── main.py            # app, CORS, router wiring
│   ├── api/               # deps.py (service singletons) + routes/{health,documents,chat,metrics}.py
│   ├── schemas/           # request/response models
│   ├── core/              # config.py, logging.py
│   ├── services/          # ingestion, retrieval, guardrails, scoring, metrics, RAG engine
│   └── tests/
├── frontend/
│   ├── src/app/           # App.tsx shell (sidebar, routes; dashboard lazy-loaded), Sidebar, BookIntro
│   ├── src/features/      # chat/, documents/, dashboard/
│   ├── src/hooks/         # useChat, useDocuments, useTheme
│   ├── src/lib/           # api, sse, format
│   ├── src/styles/        # tokens, loaders and intro keyframes, self-hosted Geist fonts
│   └── tests/             # npm test
├── docs/                  # QUICKSTART, USER_GUIDE, TROUBLESHOOTING, ARCHITECTURE, REFERENCE
├── sample-documents/
├── volumes/               # local data (gitignored)
└── docker-compose.yml  Makefile  deploy.sh  .env.example  TASK.md  BUG.md
```

## 📖 Docs

- Non-technical help: [docs/USER_GUIDE.md](docs/USER_GUIDE.md)
- Problem → fix: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)
- Full technical reference: [docs/REFERENCE.md](docs/REFERENCE.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Open work: [TASK.md](TASK.md), [BUG.md](BUG.md)

## 🧪 Tests

```bash
docker exec rag-backend python -m pytest app/tests/ -v   # backend
cd frontend && npm test && npx tsc -b                     # frontend
```

## 🔒 Notes for production

- No authentication is implemented — add it before exposing beyond trusted users.
- CORS allows the local origins in `CORS_ORIGINS`; sessions and rate limits are in-memory (single-worker assumptions).
- Back up `volumes/` (documents, vectors, `metrics.jsonl`).
