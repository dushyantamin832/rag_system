# 🤖 RAG Document Assistant

A production-ready **Retrieval-Augmented Generation (RAG)** system prototype for company business documents. This dockerized solution allows employees to chat with AI about company documents, making information easily accessible through a natural language interface.

![RAG System Architecture](https://img.shields.io/badge/Architecture-RAG-blue)
![FastAPI](https://img.shields.io/badge/Backend-FastAPI-green)
![React](https://img.shields.io/badge/Frontend-React-blue)
![ChromaDB](https://img.shields.io/badge/VectorDB-ChromaDB-orange)
![Docker](https://img.shields.io/badge/Deployment-Docker-blue)

## ✨ Features

- **📄 Document Ingestion**: Upload PDF, DOCX, TXT, and Markdown files
- **🔍 Semantic Search**: Find relevant information using vector embeddings
- **💬 AI Chatbot**: Natural language Q&A over your documents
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
                        │  OpenAI /       │
                        │  Local LLM      │
                        │  (Embeddings +  │
                        │   Generation)   │
                        └─────────────────┘
```

## 🚀 Quick Start

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) (v20.10+)
- [Docker Compose](https://docs.docker.com/compose/install/) (v2.0+)
- OpenAI API Key (recommended) or Ollama for local models

### 1. Clone and Setup

```bash
# Clone the repository
git clone <your-repo-url>
cd rag-system

# Copy environment file
cp .env.example .env

# Edit .env and add your OpenAI API key
nano .env
```

### 2. Configure Environment

Edit the `.env` file:

```env
# Required: OpenAI API Key
OPENAI_API_KEY=sk-your-api-key-here

# Optional: Change the model
OPENAI_MODEL=gpt-3.5-turbo

# Frontend API URL
VITE_API_URL=http://localhost:8000
```

### 3. Start the Application

```bash
# Build and start all services
docker-compose up --build

# Or run in detached mode
docker-compose up -d --build
```

### 4. Access the Application

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000
- **API Documentation**: http://localhost:8000/docs

## 📁 Project Structure

```
rag-system/
├── backend/                 # FastAPI Backend
│   ├── app/
│   │   ├── main.py         # FastAPI application
│   │   ├── config.py       # Configuration settings
│   │   └── services/
│   │       ├── document_processor.py  # Document parsing
│   │       ├── vector_store.py        # ChromaDB integration
│   │       └── rag_engine.py          # RAG logic
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/               # React Frontend
│   ├── src/
│   │   ├── App.tsx        # Main application
│   │   └── App.css        # Styles
│   ├── package.json
│   ├── Dockerfile
│   └── nginx.conf
├── volumes/               # Persistent data
│   ├── chroma_db/        # Vector database
│   └── documents/        # Uploaded files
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

### Using OpenAI (Recommended)

```env
OPENAI_API_KEY=sk-your-key
OPENAI_MODEL=gpt-3.5-turbo
OPENAI_EMBEDDING_MODEL=text-embedding-ada-002
```

### Using Local Models (Ollama)

1. Uncomment the Ollama service in `docker-compose.yml`
2. Pull a model: `docker-compose exec ollama ollama pull llama2`
3. Remove OpenAI API key from `.env`

### Customizing Chunking

Edit in `.env`:
```env
CHUNK_SIZE=1000        # Characters per chunk
CHUNK_OVERLAP=200      # Overlap between chunks
```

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
| `/chat` | POST | Chat with RAG |
| `/chat/stream` | POST | Stream chat responses |
| `/stats` | GET | System statistics |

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
  -d '{"query": "What is this document about?", "top_k": 5}' \
  http://localhost:8000/chat
```

## 📊 Performance Considerations

- **Chunk Size**: Smaller chunks = better retrieval, larger chunks = more context
- **Top-K**: Higher values retrieve more documents but may add noise
- **Embedding Model**: `text-embedding-ada-002` provides best quality
- **Vector DB**: ChromaDB is suitable for prototypes; consider Pinecone/Milvus for scale

## 🔒 Security Notes

- Store API keys in `.env` file (never commit)
- Use HTTPS in production
- Implement authentication for production use
- Set up proper CORS policies
- Regular backups of `volumes/` directory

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
# Consider using OpenAI instead of local models
# Reduce CHUNK_SIZE for faster embedding
# Increase server resources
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
