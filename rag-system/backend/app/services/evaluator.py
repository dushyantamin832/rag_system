"""Accuracy scoring: instant heuristic proxy + async local-LLM judge.

Proxy runs synchronously (<5ms, no model call) so every response carries
an accuracy chip immediately. The local Ollama judge refines the record
in the background (2–4s) without blocking chat.
"""

import re
from typing import Any, Dict, List

_SENT_SPLIT = re.compile(r"(?<=[.!?])\s+")


def _sentences(text: str) -> List[str]:
    parts = [s.strip() for s in _SENT_SPLIT.split(text or "") if s.strip()]
    return parts or ([text.strip()] if (text or "").strip() else [])


def proxy_scores(query: str, answer: str,
                 contexts: List[str]) -> Dict[str, float]:
    """Heuristic RAGAS-style proxies, all 0–100.

    faithfulness: % answer sentences sharing a content token with context.
    relevancy: query↔answer content-token overlap (Jaccard-ish).
    precision: share of retrieved chunks contributing to any sentence.
    """
    try:
        from .query_prep import content_tokens
    except Exception:
        content_tokens = lambda t: re.findall(r"[a-z0-9]{2,}", (t or "").lower())  # noqa: E731

    ctx_joined = " ".join(contexts or []).lower()
    ctx_tokens = set(content_tokens(ctx_joined))
    q_tokens = set(content_tokens(query))
    sents = _sentences(answer)

    supported = 0
    contributing = [0] * len(contexts or [])
    for s in sents:
        st = set(content_tokens(s))
        if st & ctx_tokens:
            supported += 1
        for i, c in enumerate(contexts or []):
            if st & set(content_tokens(c)):
                contributing[i] = 1
    faith = 100.0 * supported / len(sents) if sents and ctx_tokens else 0.0

    a_tokens = set(content_tokens(answer))
    denom = min(len(q_tokens), len(a_tokens)) or 1
    relev = 100.0 * len(q_tokens & a_tokens) / denom if q_tokens and a_tokens else 0.0

    prec = (100.0 * sum(contributing) / len(contributing)) if contributing else 0.0
    return {
        "faithfulness_pct": round(faith, 1),
        "relevancy_pct": round(min(relev, 100.0), 1),
        "precision_pct": round(prec, 1),
    }


def accuracy_of(scores: Dict[str, float]) -> float:
    """Blended accuracy chip: faithfulness-weighted (grounding first)."""
    f = scores.get("faithfulness_pct", 0) or 0
    r = scores.get("relevancy_pct", 0) or 0
    p = scores.get("precision_pct", 0) or 0
    return round(0.5 * f + 0.3 * r + 0.2 * p, 1)


JUDGE_PROMPT = """You score a RAG answer. Reply with exactly two lines:
faithfulness: <0-100>
relevancy: <0-100>
Faithfulness: what % of the answer is supported by the excerpts.
Relevancy: how well the answer addresses the question.
Question: {query}
Excerpts: {context}
Answer: {answer}"""


async def judge_answer(llm: Any, query: str, context: str,
                       answer: str) -> Dict[str, float]:
    """Local-LLM judge (phi4-mini). Never raises — returns {} on failure."""
    if llm is None:
        return {}
    try:
        resp = await llm.ainvoke(JUDGE_PROMPT.format(
            query=query[:800], context=context[:2500], answer=answer[:1500]))
        text = getattr(resp, "content", "") or ""
        out: Dict[str, float] = {}
        for key in ("faithfulness", "relevancy"):
            m = re.search(rf"{key}\s*:\s*(\d+(?:\.\d+)?)", text, re.IGNORECASE)
            if m:
                out[f"judge_{key}"] = max(0.0, min(100.0, float(m.group(1))))
        return out
    except Exception:
        return {}
