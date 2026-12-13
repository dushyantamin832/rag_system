"""
Vector store service using ChromaDB for document embeddings and retrieval.
"""

import os
import threading
import time
from typing import List, Dict, Any, Optional
from pathlib import Path

import chromadb
from chromadb.config import Settings as ChromaSettings

from ..core.config import settings
from ..core.logging import log

class VectorStore:
    """ChromaDB-based vector store for document embeddings."""
    
    def __init__(self):
        self.db_path = settings.CHROMA_DB_PATH
        self.collection_name = settings.COLLECTION_NAME
        # Listing/size caches: the UI polls these every 2s during ingestion.
        self._cache_lock = threading.Lock()
        self._docs_cache: Optional[List[Dict[str, Any]]] = None
        self._size_cache: Optional[tuple] = None  # (monotonic time, bytes)
        
        # Ensure directory exists
        Path(self.db_path).mkdir(parents=True, exist_ok=True)
        
        # Initialize ChromaDB client
        self.client = chromadb.PersistentClient(
            path=self.db_path,
            settings=ChromaSettings(
                anonymized_telemetry=False,
                allow_reset=True
            )
        )
        
        # Get or create collection
        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            metadata={"hnsw:space": "cosine"}
        )
        
        # Initialize embedding function
        self._init_embedding_function()
    
    def _init_embedding_function(self):
        """Initialize the embedding function based on configuration."""
        if settings.OPENAI_API_KEY:
            try:
                from langchain_openai import OpenAIEmbeddings
                self.embedding_function = OpenAIEmbeddings(
                    model=settings.OPENAI_EMBEDDING_MODEL,
                    openai_api_key=settings.OPENAI_API_KEY
                )
                self.embedding_provider = "openai"
            except Exception as e:
                log.error(f"Failed to initialize OpenAI embeddings: {e}")
                self._init_local_embeddings()
        else:
            self._init_local_embeddings()
    
    def _init_local_embeddings(self):
        """Initialize local embedding model (nomic-embed-text via native Ollama)."""
        try:
            from langchain_community.embeddings import OllamaEmbeddings

            self.embedding_function = OllamaEmbeddings(
                model=os.getenv("OLLAMA_EMBEDDING_MODEL", "nomic-embed-text"),
                base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
            )

            self.embedding_provider = "ollama"
            log.info("Using Ollama embeddings: nomic-embed-text")

        except Exception as e:
            raise Exception(f"Failed to initialize Ollama embeddings: {e}")

    
    def health_check(self) -> str:
        """Check if vector store is healthy."""
        try:
            count = self.collection.count()
            return f"healthy ({count} documents)"
        except Exception as e:
            return f"unhealthy: {str(e)}"
    
    def add_document(
        self, 
        doc_id: str, 
        filename: str, 
        chunks: List[Any],
        upload_date: Optional[str] = None,
    ) -> None:
        """
        Add document chunks to the vector store.
        
        Args:
            doc_id: Unique document ID
            filename: Original filename
            chunks: List of DocumentChunk objects
            upload_date: ISO timestamp (stored in metadata for listing)
        """
        if not chunks:
            return
        
        from datetime import datetime
        upload_date = upload_date or datetime.now().isoformat()

        # Prepare data for ChromaDB
        ids = []
        documents = []
        metadatas = []
        
        for chunk in chunks:
            chunk_id = f"{doc_id}_{chunk.chunk_index}"
            ids.append(chunk_id)
            documents.append(chunk.content)
            
            # Merge chunk metadata with document info
            metadata = {
                **chunk.metadata,
                "doc_id": doc_id,
                "filename": filename,
                "upload_date": upload_date,
                "status": "processed",
            }
            metadatas.append(metadata)
        
        # Generate embeddings and add to collection
        embeddings = self.embedding_function.embed_documents(documents)
        
        self.collection.add(
            ids=ids,
            embeddings=embeddings,
            documents=documents,
            metadatas=metadatas
        )
        self._invalidate()
    
    def search(
        self, 
        query: str, 
        top_k: int = 5,
        filter_dict: Optional[Dict] = None
    ) -> List[Dict[str, Any]]:
        """
        Search for relevant documents.
        
        Args:
            query: Search query
            top_k: Number of results to return
            filter_dict: Optional filter criteria
            
        Returns:
            List of search results with content and metadata
        """
        # Generate query embedding
        query_embedding = self.embedding_function.embed_query(query)
        
        # Search collection
        results = self.collection.query(
            query_embeddings=[query_embedding],
            n_results=top_k,
            where=filter_dict,
            include=["documents", "metadatas", "distances"]
        )
        
        # Format results
        formatted_results = []
        if results["ids"] and results["ids"][0]:
            for i in range(len(results["ids"][0])):
                formatted_results.append({
                    "id": results["ids"][0][i],
                    "content": results["documents"][0][i],
                    "metadata": results["metadatas"][0][i],
                    "distance": results["distances"][0][i],
                    "score": 1 - results["distances"][0][i]  # Convert distance to similarity score
                })
        
        return formatted_results
    
    def delete_document(self, doc_id: str) -> None:
        """
        Delete all chunks belonging to a document.
        
        Args:
            doc_id: Document ID to delete
        """
        self.collection.delete(
            where={"doc_id": doc_id}
        )
        self._invalidate()
    
    def _invalidate(self) -> None:
        with self._cache_lock:
            self._docs_cache = None
            self._size_cache = None

    def list_documents(self) -> List[Dict[str, Any]]:
        """List all unique documents in the store (cached until a write)."""
        with self._cache_lock:
            if self._docs_cache is None:
                self._docs_cache = self._scan_documents()
            return [dict(d) for d in self._docs_cache]

    def _scan_documents(self) -> List[Dict[str, Any]]:
        results = self.collection.get(
            include=["metadatas"]
        )
        
        # Group by doc_id
        documents = {}
        if results["metadatas"]:
            for metadata in results["metadatas"]:
                doc_id = metadata.get("doc_id")
                if doc_id and doc_id not in documents:
                    documents[doc_id] = {
                        "id": doc_id,
                        "filename": metadata.get("filename", "Unknown"),
                        "upload_date": metadata.get("upload_date", "Unknown"),
                        "status": "processed",
                        "chunk_count": 0,
                        # Which PDF extractor produced these vectors
                        # ("unknown" for chunks ingested before tagging).
                        "extractor": metadata.get("extractor", "unknown"),
                    }
                if doc_id:
                    documents[doc_id]["chunk_count"] += 1
        
        return list(documents.values())

    def get_all_documents(self) -> Dict[str, Any]:
        """Return all ids/documents/metadatas (for BM25 cold-start rebuild)."""
        try:
            res = self.collection.get(include=["documents", "metadatas"])
            return {
                "ids": res.get("ids", []),
                "documents": res.get("documents", []),
                "metadatas": res.get("metadatas", []),
            }
        except Exception:
            return {"ids": [], "documents": [], "metadatas": []}
    
    def get_document_count(self) -> int:
        """Get total number of unique documents."""
        docs = self.list_documents()
        return len(docs)
    
    def get_chunk_count(self) -> int:
        """Get total number of chunks."""
        return self.collection.count()
    
    def get_storage_size(self) -> int:
        """Get storage size in bytes (cached for 30s)."""
        if self._size_cache and time.monotonic() - self._size_cache[0] < 30:
            return self._size_cache[1]
        total_size = 0
        db_path = Path(self.db_path)
        if db_path.exists():
            for entry in os.scandir(db_path):
                if entry.is_file():
                    total_size += entry.stat().st_size
                elif entry.is_dir():
                    total_size += self._get_dir_size(entry.path)
        self._size_cache = (time.monotonic(), total_size)
        return total_size
    
    def _get_dir_size(self, path: str) -> int:
        """Get directory size recursively."""
        total = 0
        for entry in os.scandir(path):
            if entry.is_file():
                total += entry.stat().st_size
            elif entry.is_dir():
                total += self._get_dir_size(entry.path)
        return total
    
    def reset(self) -> None:
        """Reset the entire vector store (use with caution)."""
        self.client.reset()
        self.collection = self.client.get_or_create_collection(
            name=self.collection_name,
            metadata={"hnsw:space": "cosine"}
        )
        self._invalidate()
