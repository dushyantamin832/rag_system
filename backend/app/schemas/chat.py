"""Chat and feedback schemas."""

from typing import List, Optional

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000, description="User query")
    session_id: Optional[str] = Field(None, max_length=128, pattern=r"^[A-Za-z0-9_.:-]+$", description="Chat session ID")
    top_k: int = Field(3, ge=1, le=10, description="Number of relevant documents to retrieve")


class ChatResponse(BaseModel):
    answer: str
    sources: List[dict]
    session_id: str
    processing_time: float
    accuracy_pct: Optional[float] = Field(None, description="Blended accuracy score 0-100 (proxy instantly, refined by async judge)")
    request_id: Optional[str] = Field(None, description="Metrics record id for dashboard deep-link")


class FeedbackRequest(BaseModel):
    request_id: str = Field(..., description="Metrics record id from chat response")
    vote: str = Field(..., description="'up', 'down', or 'clear' (undo my vote)")
