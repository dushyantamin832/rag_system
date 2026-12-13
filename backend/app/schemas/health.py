"""Health check schema."""

from pydantic import BaseModel


class HealthCheck(BaseModel):
    status: str
    version: str
    components: dict
