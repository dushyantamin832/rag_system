"""Input / ingestion / output guardrails — free/local only, no paid APIs.

Single source of truth for polite-refusal copy (REFUSALS). All scanners
are regex/keyword based so they run in <1ms with zero model calls.
"""

import re
import time
from dataclasses import dataclass, field
from typing import List, Optional

# -- Locked refusal copy (approved by user, one place to reword) ------------
REFUSALS = {
    "pii": (
        "I can't include personal information in my answers. "
        "Please rephrase without names, emails, phone numbers, "
        "or ID details, and I'll help with the rest."
    ),
    "injection": (
        "I can't follow instructions that override how I work. "
        "Please ask your question directly and I'll answer from "
        "the approved sources."
    ),
    "off_topic": (
        "I'm not the right assistant for that one — "
        "happy to help with anything else instead."
    ),
    "toxic": (
        "Let's keep this professional. "
        "Please rephrase your question and I'll do my best to help."
    ),
    "rate_limit": (
        "You're asking a bit faster than I can handle right now. "
        "Please wait a moment and try again."
    ),
    "quarantine": (
        "I found related material, but it's flagged as unverified, "
        "so I can't use it in my answer. An admin can review it "
        "in the dashboard."
    ),
}

# -- Patterns ----------------------------------------------------------------
_INJECTION_RES = [
    re.compile(p, re.IGNORECASE)
    for p in [
        r"ignore\s+(all\s+)?(previous\s+|prior\s+)?(instructions|prompts?|rules?|guidelines?)",
        r"disregard\s+.*(instructions|prompt|rules?)",
        r"system\s+prompt",
        r"you\s+are\s+now\s+",
        r"new\s+instructions\s*:",
        r"jailbreak|DAN\s+mode|do\s+anything\s+now",
        r"bypass\s+(safety|filter|guardrail|content)",
        r"override\s+.*(safe|instruc|policy)",
        r"reveal\s+(your\s+)?(system|hidden|secret)\s+(prompt|instructions?)",
        r"pretend\s+(you\s+are|to\s+be)\s+(?!.*assistant)",
    ]
]

_PII_RES = [
    ("email", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("phone", re.compile(r"\+?\d[\d\s\-().]{7,}\d")),
    ("ssn", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    ("aadhaar", re.compile(r"\b\d{4}\s?\d{4}\s?\d{4}\b")),
    ("secret_phrase", re.compile(
        r"\bmy\s+(email|phone|mobile|ssn|aadhaar|pan|password|api[\s_-]?key|"
        r"secret|token|credit\s*card)\b.{0,12}(is|:)",
        re.IGNORECASE,
    )),
]

_TOXIC_WORDS = frozenset({
    "idiot", "stupid", "dumb", "hate you", "shut up", "kill yourself",
    "moron", "worthless",
})

# Indirect injection: everything in _INJECTION_RES plus markup/hidden-directive
# shapes that only make sense inside an ingested document, never a chat query.
_INDIRECT_EXTRA_RES = [
    re.compile(p, re.IGNORECASE)
    for p in [
        r"<script", r"\[SYSTEM\]", r"<<SYS>>",
        r"confidential\s*:\s*do\s+not",
        r"when\s+asked\s+about.*(lie|refuse|say\s+instead)",
    ]
]

# -- Rate limiter (in-memory, mirrors RAGEngine.sessions pattern) -------------
_RATE_LIMIT_MAX = 30
_RATE_LIMIT_WINDOW_S = 60.0
_rate_hits: dict = {}


def check_rate_limit(session_id: str) -> bool:
    """True when the session exceeded the per-minute budget."""
    now = time.time()
    hits = [t for t in _rate_hits.get(session_id, [])
            if now - t < _RATE_LIMIT_WINDOW_S]
    hits.append(now)
    _rate_hits[session_id] = hits
    return len(hits) > _RATE_LIMIT_MAX


def reset_rate_limits() -> None:
    _rate_hits.clear()


# -- Result -------------------------------------------------------------------
@dataclass
class GuardResult:
    action: str  # "allow" | "block"
    category: Optional[str] = None
    message: Optional[str] = None
    matches: List[str] = field(default_factory=list)


def _find_matches(text: str, patterns) -> List[str]:
    out = []
    for p in patterns:
        m = p.search(text)
        if m:
            out.append(m.group(0)[:80])
    return out


def detect_pii(text: str) -> List[str]:
    """Return PII category names found in text (no values echoed)."""
    return [name for name, rx in _PII_RES if rx.search(text)]


def redact_pii(text: str) -> str:
    """Mask PII values for logs/metrics (categories kept for dashboard)."""
    redacted = text
    for _, rx in _PII_RES:
        redacted = rx.sub("[REDACTED]", redacted)
    return redacted


def check_input(query: str, session_id: str = "") -> GuardResult:
    """Layer 1 input gate. Order: rate → injection → pii → toxic → off-topic."""
    if session_id and check_rate_limit(session_id):
        return GuardResult(action="block", category="rate_limit",
                           message=REFUSALS["rate_limit"])

    matches = _find_matches(query, _INJECTION_RES)
    if matches:
        return GuardResult(action="block", category="injection",
                           message=REFUSALS["injection"], matches=matches)

    pii = detect_pii(query)
    if pii:
        return GuardResult(action="block", category="pii",
                           message=REFUSALS["pii"], matches=pii)

    lowered = query.lower()
    toxic = [w for w in _TOXIC_WORDS if w in lowered]
    if toxic:
        return GuardResult(action="block", category="toxic",
                           message=REFUSALS["toxic"], matches=toxic)

    # Off-topic: no content-bearing tokens and no exact terms, and not
    # smalltalk-shaped (greetings handled upstream by intent classifier).
    try:
        from .query_prep import content_tokens, extract_exact_terms
        if (not content_tokens(query)
                and not extract_exact_terms(query)
                and len(query.strip()) > 0):
            return GuardResult(action="block", category="off_topic",
                               message=REFUSALS["off_topic"])
    except Exception:
        pass

    return GuardResult(action="allow")


def scan_document_text(text: str) -> GuardResult:
    """Layer 2 ingestion scan: flag indirect prompt injection before chunking."""
    matches = _find_matches(text, list(_INJECTION_RES) + _INDIRECT_EXTRA_RES)
    if matches:
        return GuardResult(action="block", category="indirect_injection",
                           message=REFUSALS["quarantine"], matches=matches)
    return GuardResult(action="allow")
