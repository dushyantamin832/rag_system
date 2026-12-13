# 🚀 Quick Start Guide

Get VYAS running in 5 minutes!

## Prerequisites

- Docker & Docker Compose installed
- [Ollama](https://ollama.com/) installed **natively** (Metal-accelerated on Mac)
- No API keys needed — local models are the default (OpenAI is an optional fallback)

## Step-by-Step Setup

### 1. Navigate to the project

```bash
cd <repo-folder>
```

### 2. Configure environment + pull models

```bash
# Copy the example environment file
cp .env.example .env

# Native Ollama serves the models (Metal-accelerated, fastest)
ollama pull phi4-mini:3.8b
ollama pull nomic-embed-text
```

Defaults in `docker-compose.yml` already point the backend at host Ollama via `http://host.docker.internal:11434` — no `.env` edits needed for the standard setup. (Only add `OPENAI_API_KEY` to `.env` if you want the OpenAI fallback path.)

### 3. Deploy

```bash
# Option 1: Use the deployment script
./deploy.sh

# Option 2: Use Make
make build && make up

# Option 3: Manual Docker
docker compose up --build -d
```

### 4. Access the application

| Service | URL | Description |
|---------|-----|-------------|
| VYAS chat | http://localhost:3000 | Chat interface |
| Dashboard | http://localhost:3000/dashboard | Accuracy + guardrails |
| Backend API | http://localhost:8000 | REST API |
| API Docs | http://localhost:8000/docs | Interactive docs |

### 5. Test with sample document

1. Open http://localhost:3000
2. Click "Upload Document" in the sidebar
3. Select `sample-documents/company-handbook.md`
4. Wait for processing (check stats cards — the document gets a **Ready** badge)
5. Ask: "What are the company benefits?"
6. Open http://localhost:3000/dashboard — your question appears with an accuracy score; try the 👍 vote button

## Common Commands

```bash
# View logs
docker compose logs -f

# Stop services
docker compose down

# Restart
docker compose restart

# Check health
curl http://localhost:8000/health

# View stats
curl http://localhost:8000/stats
```

## Troubleshooting

Stale UI after an update (no Dashboard button)? Hard-refresh once (`Cmd+Shift+R`) or use a private window — see [TROUBLESHOOTING.md](TROUBLESHOOTING.md#1-ui-shows-old-design--no-dashboard-button--dashboard-looks-like-chat).

**Backend won't start**
```bash
# Check logs
docker compose logs backend

# Models must be pulled natively
ollama list  # expect phi4-mini:3.8b + nomic-embed-text
```

**Frontend can't connect to backend**
```bash
# Check if backend is running
curl http://localhost:8000/health

# Restart both services
docker compose restart
```

**Documents not processing**
- Check file format (PDF, DOCX, TXT, MD only)
- Max file size: 50MB
- Check backend logs for errors

## Next Steps

1. **Upload your documents** - Start with a few PDFs
2. **Test queries** - Ask questions about your content
3. **Open the dashboard** - Watch accuracy scores and guardrail events
4. **Read the user guide** - [USER_GUIDE.md](USER_GUIDE.md) (non-technical)
5. **Scale** - See ARCHITECTURE.md for production deployment

## Demo Script for Your Manager

1. **Show VYAS**: "This is our AI knowledge navigator over company documents"
2. **Upload a document**: Drag and drop a company document
3. **Ask questions**: "What's our vacation policy?"
4. **Show sources + trust score**: Click sources; point at the accuracy chip
5. **Open the dashboard**: "Every answer is scored and audited here"
6. **Mention scalability**: "This prototype can scale to thousands of documents"

## Need Help?

- Non-technical help: [USER_GUIDE.md](USER_GUIDE.md)
- Problem → fix: [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
- Check full documentation: [REFERENCE.md](REFERENCE.md)
- Architecture details: [ARCHITECTURE.md](ARCHITECTURE.md)
- API reference: http://localhost:8000/docs

---

**Happy chatting with your documents! 🤖📚**