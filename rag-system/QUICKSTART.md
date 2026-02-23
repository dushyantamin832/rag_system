# 🚀 Quick Start Guide

Get your RAG system running in 5 minutes!

## Prerequisites

- Docker & Docker Compose installed
- OpenAI API key (get one at https://platform.openai.com/api-keys)

## Step-by-Step Setup

### 1. Navigate to the project

```bash
cd rag-system
```

### 2. Configure environment

```bash
# Copy the example environment file
cp .env.example .env

# Edit .env and add your OpenAI API key
nano .env  # or use any text editor
```

Your `.env` file should look like:
```env
OPENAI_API_KEY=sk-your-actual-api-key-here
OPENAI_MODEL=gpt-3.5-turbo
VITE_API_URL=http://localhost:8000
```

### 3. Deploy

```bash
# Option 1: Use the deployment script
./deploy.sh

# Option 2: Use Make
make build && make up

# Option 3: Manual Docker
docker-compose up --build -d
```

### 4. Access the application

| Service | URL | Description |
|---------|-----|-------------|
| Frontend | http://localhost:3000 | Chat interface |
| Backend API | http://localhost:8000 | REST API |
| API Docs | http://localhost:8000/docs | Interactive docs |

### 5. Test with sample document

1. Open http://localhost:3000
2. Click "Upload Document" in the sidebar
3. Select `sample-documents/company-handbook.md`
4. Wait for processing (check stats cards)
5. Ask: "What are the company benefits?"

## Common Commands

```bash
# View logs
docker-compose logs -f

# Stop services
docker-compose down

# Restart
docker-compose restart

# Check health
curl http://localhost:8000/health

# View stats
curl http://localhost:8000/stats
```

## Troubleshooting

**Backend won't start**
```bash
# Check logs
docker-compose logs backend

# Verify API key is set
grep OPENAI_API_KEY .env
```

**Frontend can't connect to backend**
```bash
# Check if backend is running
curl http://localhost:8000/health

# Restart both services
docker-compose restart
```

**Documents not processing**
- Check file format (PDF, DOCX, TXT, MD only)
- Max file size: 50MB
- Check backend logs for errors

## Next Steps

1. **Upload your documents** - Start with a few PDFs
2. **Test queries** - Ask questions about your content
3. **Customize** - Edit `.env` to change models
4. **Scale** - See ARCHITECTURE.md for production deployment

## Demo Script for Your Manager

1. **Show the interface**: "This is our AI-powered document assistant"
2. **Upload a document**: Drag and drop a company document
3. **Ask questions**: "What's our vacation policy?"
4. **Show sources**: Click to see which document provided the answer
5. **Highlight stats**: "We can track document usage and storage"
6. **Mention scalability**: "This prototype can scale to thousands of documents"

## Need Help?

- Check full documentation: [README.md](README.md)
- Architecture details: [ARCHITECTURE.md](ARCHITECTURE.md)
- API reference: http://localhost:8000/docs

---

**Happy chatting with your documents! 🤖📚**