"""Dashboard metrics, guardrail events and feedback."""

from fastapi import APIRouter, HTTPException

from ...schemas.chat import FeedbackRequest
from ..deps import metrics

router = APIRouter()


@router.get("/metrics/overview", tags=["Metrics"])
async def metrics_overview():
    """Dashboard KPIs: accuracy averages, block rate, latency percentiles."""
    return metrics.overview()


@router.get("/metrics/requests", tags=["Metrics"])
async def metrics_requests(limit: int = 50, offset: int = 0):
    """Per-request log with accuracy % (newest first)."""
    return metrics.requests(limit=min(limit, 200), offset=offset)


@router.get("/metrics/requests/{request_id}", tags=["Metrics"])
async def metrics_request(request_id: str):
    """One request with its full answer and retrieved passages."""
    record = metrics.get(request_id)
    if record is None:
        raise HTTPException(status_code=404, detail="request_id not found")
    return record


@router.get("/metrics/timeseries", tags=["Metrics"])
async def metrics_timeseries(bucket: str = "hour", limit: int = 48):
    """Accuracy/latency buckets for dashboard graphs."""
    return metrics.timeseries(bucket=bucket, limit=min(limit, 200))


@router.get("/guardrails/events", tags=["Metrics"])
async def guardrail_events(limit: int = 50):
    """Blocked-request feed for the dashboard."""
    return metrics.guardrail_events(limit=min(limit, 200))


@router.post("/metrics/feedback", tags=["Metrics"])
async def metrics_feedback(body: FeedbackRequest):
    """Thumbs up/down on a response → golden-set candidate signal.

    vote='clear' undoes the voter's own vote (sets it back to None).
    """
    if body.vote not in ("up", "down", "clear"):
        raise HTTPException(status_code=400, detail="vote must be 'up', 'down', or 'clear'")
    rec = metrics.feedback(body.request_id, None if body.vote == "clear" else body.vote)
    if rec is None:
        raise HTTPException(status_code=404, detail="request_id not found")
    return {"ok": True}


@router.post("/metrics/reset", tags=["Metrics"])
async def metrics_reset():
    """Wipe all dashboard metrics (requests, votes, judge scores).

    Scope is metrics only — documents and vectors are untouched.
    """
    removed = metrics.reset()
    return {"ok": True, "removed": removed}
