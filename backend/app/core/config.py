"""
Configuration settings for the RAG system.
"""

from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""
    
    # API Settings
    API_HOST: str = "0.0.0.0"
    API_PORT: int = 8000
    DEBUG: bool = False
    # Comma-separated browser origins allowed to call the API.
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173"
    
    # OpenAI Settings
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-3.5-turbo"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-ada-002"
    
    # Vector Store Settings
    CHROMA_DB_PATH: str = "/app/chroma_db"
    COLLECTION_NAME: str = "business_documents"
    
    # Document Processing Settings
    CHUNK_SIZE: int = 600
    CHUNK_OVERLAP: int = 120
    PDF_EXTRACTOR: str = "pymupdf"  # "pymupdf" | "pypdf" (flag-based, switch via env)
    UPLOAD_DIR: str = "/app/uploads"
    MAX_FILE_SIZE: int = 50 * 1024 * 1024  # 50MB
    
    # RAG Settings
    DEFAULT_TOP_K: int = 5
    SIMILARITY_THRESHOLD: float = 0.3
    MAX_CONTEXT_LENGTH: int = 4000
    # Hybrid retrieval (dense + BM25) settings — free/local, no paid reranker.
    RETRIEVAL_K: int = 20        # candidates per branch before RRF fusion
    RRF_K: int = 60              # RRF constant: score += 1/(RRF_K + rank)
    ENABLE_LOCAL_REWRITE: bool = False  # opt-in query rewrite via local Ollama
    
    # Local Model Settings (fallback if no OpenAI key)
    USE_LOCAL_MODELS: bool = False
    LOCAL_EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    
    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    """Get cached settings instance."""
    return Settings()


settings = get_settings()