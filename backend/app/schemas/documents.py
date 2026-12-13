"""Document schemas."""

from typing import Optional

from pydantic import BaseModel


class DocumentInfo(BaseModel):
    id: str
    filename: str
    upload_date: str
    status: str
    chunk_count: Optional[int] = None
