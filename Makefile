# RAG System Makefile
# Provides convenient commands for development and deployment

.PHONY: help build up down logs clean test dev install

# Default target
help:
	@echo "RAG System - Available Commands:"
	@echo ""
	@echo "  make build      - Build all Docker images"
	@echo "  make up         - Start all services"
	@echo "  make down       - Stop all services"
	@echo "  make restart    - Restart all services"
	@echo "  make logs       - View logs from all services"
	@echo "  make clean      - Remove containers and volumes"
	@echo "  make test       - Run backend tests"
	@echo "  make dev        - Run services in development mode"
	@echo "  make install    - Install dependencies locally"
	@echo "  make shell      - Open shell in backend container"
	@echo "  make docs       - View API documentation"
	@echo ""

# Build all services
build:
	docker compose build

# Start services
up:
	docker compose up -d

# Stop services
down:
	docker compose down

# Restart services
restart: down up

# View logs
logs:
	docker compose logs -f

# Clean up
clean:
	docker compose down -v --remove-orphans
	docker system prune -f

# Run tests
test:
	docker exec rag-backend python -m pytest app/tests -v

# Development mode (with hot reload)
dev:
	docker compose -f docker-compose.yml -f docker-compose.dev.yml up

# Install dependencies locally
install:
	cd backend && pip install -r requirements.txt
	cd frontend && npm install

# Open shell in backend
shell:
	docker compose exec backend /bin/bash

# View API docs
docs:
	@echo "Opening API documentation at http://localhost:8000/docs"
	@open http://localhost:8000/docs || xdg-open http://localhost:8000/docs || echo "Please open http://localhost:8000/docs manually"

# Check health
health:
	@curl -s http://localhost:8000/health | python -m json.tool

# Reset database (WARNING: Deletes all data!)
reset:
	@echo "WARNING: This will delete all documents and embeddings!"
	@read -p "Are you sure? [y/N] " confirm && [ $$confirm = y ] && docker compose exec backend python -c "from app.services.vector_store import VectorStore; from app.services.hybrid_store import HybridStore; VectorStore().reset(); HybridStore().reset()" && docker compose restart backend || echo "Cancelled"

# Backup data
backup:
	@mkdir -p backups
	@tar -czf backups/rag-backup-$$(date +%Y%m%d-%H%M%S).tar.gz volumes/
	@echo "Backup created in backups/"

# Restore data
restore:
	@ls -1 backups/ | tail -5
	@read -p "Enter backup filename: " filename && tar -xzf backups/$$filename -C .

# Show stats
stats:
	@curl -s http://localhost:8000/stats | python -m json.tool