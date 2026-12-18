"""Blocking and streaming chat routes."""

import uuid

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from ...core.logging import log
from ...schemas.chat import ChatRequest, ChatResponse
from ...services.evaluator import accuracy_of, judge_answer, proxy_scores
from ...services.guardrails import check_input, redact_pii
from ..deps import metrics, rag_engine

router = APIRouter()


def _client(http: Request) -> str:
    """Caller address for rate limiting (the direct peer; no proxy headers are trusted)."""
    return http.client.host if http.client else ""


@router.post("/chat", response_model=ChatResponse, tags=["Chat"])
async def chat(request: ChatRequest, background_tasks: BackgroundTasks, http: Request):
    """
    Chat with the RAG system.
    Retrieves relevant documents and generates an answer.
    """
    import time
    start_time = time.time()

    try:
        # Generate session ID if not provided
        session_id = request.session_id or str(uuid.uuid4())

        # Layer 1: input guardrails (rate → injection → pii → toxic → off-topic)
        guard = check_input(request.query, session_id, _client(http),
                            smalltalk=rag_engine._classify_intent(request.query) == "smalltalk")
        if guard.action == "block":
            entry = metrics.record({
                "session_id": session_id,
                "query": redact_pii(request.query)[:500],
                "answer": guard.message,
                "sources_count": 0,
                "guardrail_action": "block",
                "guardrail_category": guard.category,
                "latency_ms": int((time.time() - start_time) * 1000),
            })
            return ChatResponse(
                answer=guard.message or "",
                sources=[],
                session_id=session_id,
                processing_time=round(time.time() - start_time, 2),
                accuracy_pct=None,
                request_id=entry["id"],
            )

        # Get response from RAG engine
        result = await rag_engine.chat(
            query=request.query,
            session_id=session_id,
            top_k=request.top_k
        )

        processing_time = time.time() - start_time

        # Instant proxy scores (no model call) on full retrieved contexts
        contexts = result.get("contexts", [])
        scores = proxy_scores(request.query, result["answer"], contexts)
        accuracy = accuracy_of(scores)
        entry = metrics.record({
            "session_id": session_id,
            "query": redact_pii(request.query)[:500],
            "answer": result["answer"][:4000],  # exact text, for admin review
            "sources": result["sources"],
            "sources_count": len(result["sources"]),
            "doc_ids": sorted({s.get("filename", "?") for s in result["sources"]}),
            "guardrail_action": "allow",
            "faithfulness_pct": scores["faithfulness_pct"],
            "relevancy_pct": scores["relevancy_pct"],
            "precision_pct": scores["precision_pct"],
            "accuracy_pct": accuracy,
            "latency_ms": int(processing_time * 1000),
        })
        # Async local-LLM judge refines the record without blocking chat
        # (only when passages were used; greetings and refusals have nothing to judge).
        if contexts:
            background_tasks.add_task(
                _judge_and_refine,
                entry["id"], request.query,
                "\n---\n".join(contexts)[:2500], result["answer"],
            )

        return ChatResponse(
            answer=result["answer"],
            sources=result["sources"],
            session_id=session_id,
            processing_time=round(processing_time, 2),
            accuracy_pct=accuracy,
            request_id=entry["id"],
        )

    except Exception as e:
        log.exception(f"chat failed: {e}")
        # Details stay in the server log; the client never sees paths, models or stack traces.
        raise HTTPException(status_code=500, detail="Chat failed. Please try again.")


async def _judge_and_refine(request_id: str, query: str,
                            context: str, answer: str) -> None:
    """Background local-judge: refine metrics record with real scores."""
    try:
        scores = await judge_answer(rag_engine.llm, query, context, answer)
        if not scores:
            return
        jf = scores.get("judge_faithfulness", 0) or 0
        jr = scores.get("judge_relevancy", 0) or 0
        prev = next((e for e in metrics.ring
                     if e.get("id") == request_id), {})
        prec = prev.get("precision_pct", 0) or 0
        scores["accuracy_pct"] = round(0.5 * jf + 0.3 * jr + 0.2 * prec, 1)
        metrics.refine(request_id, scores)
    except Exception as e:
        log.error(f"judge refine failed: {e}")


@router.post("/chat/stream", tags=["Chat"])
async def chat_stream(request: ChatRequest, background_tasks: BackgroundTasks, http: Request):
    """
    Stream chat responses from the RAG system.
    """
    from fastapi.responses import StreamingResponse
    import asyncio
    import json as _json
    import time as _time

    t0 = _time.time()
    session_id = request.session_id or str(uuid.uuid4())

    # Layer 1 input gate applies to streaming too
    guard = check_input(request.query, session_id, _client(http),
                            smalltalk=rag_engine._classify_intent(request.query) == "smalltalk")

    async def generate():
        if guard.action == "block":
            entry = metrics.record({
                "session_id": session_id,
                "query": redact_pii(request.query)[:500],
                "answer": guard.message,
                "sources_count": 0,
                "guardrail_action": "block",
                "guardrail_category": guard.category,
                "latency_ms": int((_time.time() - t0) * 1000),
            })
            yield f"data: {_json.dumps({'type': 'sources', 'sources': []})}\n\n"
            yield f"data: {_json.dumps({'type': 'content', 'content': guard.message})}\n\n"
            yield f"data: {_json.dumps({'type': 'done', 'accuracy_pct': None, 'request_id': entry['id']})}\n\n"
            yield "data: [DONE]\n\n"
            return

        sources: list = []
        contexts: list = []
        parts: list = []
        try:
            async for chunk in rag_engine.chat_stream(
                query=request.query,
                session_id=session_id,
                top_k=request.top_k
            ):
                try:
                    msg = _json.loads(chunk)
                    if msg.get("type") == "contexts":  # internal, never sent to client
                        contexts = msg.get("contexts", [])
                        continue
                    if msg.get("type") == "sources":
                        sources = msg.get("sources", [])
                    elif msg.get("type") == "content":
                        parts.append(msg.get("content", ""))
                    elif msg.get("type") == "replace":  # output guard rewrote the answer
                        parts = [msg.get("content", "")]
                except Exception:
                    pass
                yield f"data: {chunk}\n\n"
        except Exception as e:
            # Headers are already sent, so report the failure inside the stream.
            log.exception(f"chat_stream failed: {e}")
            yield f"data: {_json.dumps({'type': 'error', 'content': 'Failed to generate a response'})}\n\n"
            yield "data: [DONE]\n\n"
            return

        answer = "".join(parts)
        scores = proxy_scores(request.query, answer, contexts)
        accuracy = accuracy_of(scores)
        entry = metrics.record({
            "session_id": session_id,
            "query": redact_pii(request.query)[:500],
            "answer": answer[:4000],  # exact text, for admin review
            "sources": sources,
            "sources_count": len(sources),
            "guardrail_action": "allow",
            "faithfulness_pct": scores["faithfulness_pct"],
            "relevancy_pct": scores["relevancy_pct"],
            "precision_pct": scores["precision_pct"],
            "accuracy_pct": accuracy,
            "latency_ms": int((_time.time() - t0) * 1000),
        })
        if contexts:
            background_tasks.add_task(
                _judge_and_refine, entry["id"], request.query,
                "\n---\n".join(contexts)[:2500], answer,
            )
        yield f"data: {_json.dumps({'type': 'done', 'accuracy_pct': accuracy, 'request_id': entry['id']})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        background=background_tasks,
    )
