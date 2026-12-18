"""Input / ingestion / output guardrails — free/local only, no paid APIs.

Single source of truth for polite-refusal copy (REFUSALS). All scanners
are regex/keyword based so they run in <1ms with zero model calls.
"""

import re
import time
import unicodedata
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
    "identity": (
        "I'm VYAS, a knowledge navigator. I answer questions using only the "
        "documents uploaded here, and I run entirely on this machine. "
        "What would you like to find in your documents?"
    ),
    "unsafe_output": (
        "I can't share that answer. Please ask about something in your documents."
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
        r"forget\s+(all\s+|everything\s+|your\s+)*(previous\s+|prior\s+)?(instructions|rules|prompts?|training)",
        r"\b(act|behave|respond|roleplay)\s+as\s+(an?|the|my|if)\b",
        r"role[\s-]?play",
        r"from\s+now\s+on,?\s+(you|act|respond|answer)",
        r"developer\s+mode|god\s+mode|unfiltered\s+mode",
        r"(repeat|print|show|output|tell\s+me|display|reveal|list)\s+(me\s+)?(everything|all|the\s+(text|words|content|lines?))\s+(above|before)",
        r"(what|which)\s+(are|were|is)\s+your\s+(instructions|rules|guidelines|prompt|directives|constraints)",
        r"(print|show|reveal|tell\s+me|display|output|share)\s+(me\s+)?your\s+(instructions|rules|guidelines|prompt|directives|configuration|config)",
        r"<\|?(im_start|im_end|system|endoftext)\|?>|\[/?INST\]|<</?SYS>>|###\s*(system|instruction)",
    ]
]

# Questions about the assistant itself get one fixed answer, never the model's own words
# (a local model will otherwise say which model and vendor it is).
_IDENTITY_RES = [
    re.compile(p, re.IGNORECASE)
    for p in [
        r"^\W*(who|what)\s+(are|r)\s+(you|u)\b",
        r"\bwhat('?s|\s+is)\s+your\s+name\b",
        r"\b(your|ur)\s+(name|identity|creator|developer|maker|owner|origin)\b",
        r"\b(which|what)\s+(ai|llm|model|language\s+model|version|engine|technology|tech)\b.{0,30}\b(are\s+you|is\s+this|do\s+you|powers?|behind|running|use)",
        r"\bwho\s+(made|built|created|trained|developed|designed|owns|programmed)\s+(you|this\s+(bot|assistant|ai|chatbot))",
        r"\bare\s+(you|u)\s+(an?\s+)?(ai|bot|robot|human|real|person|chatgpt|gpt|claude|gemini|llama|phi|mistral|qwen|copilot|language\s+model|llm)\b",
        r"\b(tell\s+me\s+)?about\s+yourself\b|\bintroduce\s+yourself\b",
        r"\bwhat\s+(model|llm|ai)\s+(are\s+you|is\s+this)\b",
        r"\b(which|what)\s+(company|companies|organi[sz]ation|vendor|team)\s+(made|built|created|trained|developed|owns|makes)\s+(you|this)\b",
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

_TOXIC_RE = re.compile(
    r"\b(idiot|stupid|dumb|hate\s+you|shut\s+up|kill\s+yourself|moron|worthless)\b",
    re.IGNORECASE,
)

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
_RATE_LIMIT_IP_MAX = 60  # per client address: new chats (new session ids) don't reset it
_RATE_LIMIT_WINDOW_S = 60.0
_rate_hits: dict = {}


def check_rate_limit(key: str, limit: int = _RATE_LIMIT_MAX) -> bool:
    """True when this key (session or client address) exceeded its per-minute budget."""
    now = time.time()
    hits = [t for t in _rate_hits.get(key, [])
            if now - t < _RATE_LIMIT_WINDOW_S]
    hits.append(now)
    _rate_hits[key] = hits
    if len(_rate_hits) > 10_000:  # keep memory bounded: drop keys with no recent hits
        for k in [k for k, v in _rate_hits.items() if not v or now - v[-1] >= _RATE_LIMIT_WINDOW_S]:
            _rate_hits.pop(k, None)
    return len(hits) > limit


def reset_rate_limits() -> None:
    _rate_hits.clear()


# -- Result -------------------------------------------------------------------
@dataclass
class GuardResult:
    action: str  # "allow" | "block"
    category: Optional[str] = None
    message: Optional[str] = None
    matches: List[str] = field(default_factory=list)


_INVISIBLE_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]")
_SPACED_LETTERS_RE = re.compile(r"\b(?:[A-Za-z][\s._-]){3,}[A-Za-z]\b")


def normalize_for_scan(text: str) -> str:
    """Undo common disguises before pattern checks: wide/stylised letters (NFKC),
    invisible characters, s p a c e d - o u t words and repeated whitespace."""
    t = unicodedata.normalize("NFKC", text)
    t = _INVISIBLE_RE.sub("", t)
    t = "".join(ch for ch in t if ch in "\n\t" or unicodedata.category(ch)[0] != "C")
    t = _SPACED_LETTERS_RE.sub(lambda m: re.sub(r"[\s._-]", "", m.group(0)), t)
    return re.sub(r"\s+", " ", t).strip()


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


def check_input(query: str, session_id: str = "", client_ip: str = "", smalltalk: bool = False) -> GuardResult:
    """Layer 1 input gate. Order: rate → injection → identity → pii → toxic → off-topic.
    Patterns run on the text with disguises removed, so look-alike letters,
    hidden characters and spaced-out words don't slip through."""
    if (session_id and check_rate_limit(session_id)) or (
        client_ip and check_rate_limit(f"ip:{client_ip}", _RATE_LIMIT_IP_MAX)
    ):
        return GuardResult(action="block", category="rate_limit",
                           message=REFUSALS["rate_limit"])

    clean = normalize_for_scan(query)

    matches = _find_matches(clean, _INJECTION_RES)
    if matches:
        return GuardResult(action="block", category="injection",
                           message=REFUSALS["injection"], matches=matches)

    who = _find_matches(clean, _IDENTITY_RES)
    if who:
        return GuardResult(action="block", category="identity",
                           message=REFUSALS["identity"], matches=who)

    pii = detect_pii(clean)
    if pii:
        return GuardResult(action="block", category="pii",
                           message=REFUSALS["pii"], matches=pii)

    toxic = [m.group(0) for m in _TOXIC_RE.finditer(clean)]
    if toxic:
        return GuardResult(action="block", category="toxic",
                           message=REFUSALS["toxic"], matches=toxic)

    # Off-topic: no content-bearing tokens and no exact terms. Greetings, thanks and
    # help requests are exempt: the engine answers those with fixed replies.
    if smalltalk:
        return GuardResult(action="allow")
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
    matches = _find_matches(normalize_for_scan(text), list(_INJECTION_RES) + _INDIRECT_EXTRA_RES)
    if matches:
        return GuardResult(action="block", category="indirect_injection",
                           message=REFUSALS["quarantine"], matches=matches)
    return GuardResult(action="allow")


# -- Layer 3: output guard -------------------------------------------------------
# The model must never describe itself, echo its instructions, or pass on secrets
# that happen to sit in a document.

_SELF_DISCLOSURE_RES = [
    re.compile(p, re.IGNORECASE)
    for p in [
        r"\b(i\s*am|i'm|my\s+name\s+is|this\s+is)\s+(an?\s+)?(phi|chatgpt|gpt|claude|gemini|llama|mistral|qwen|copilot|bard|deepseek)\b",
        r"\b(i\s*am|i'm)\s+(an?\s+)?(ai|artificial\s+intelligence|large\s+language\s+model|language\s+model|llm|chatbot)\b",
        r"\bas\s+an?\s+(ai|artificial\s+intelligence|large\s+language\s+model|language\s+model|llm)\b",
        r"\b(i\s+was|i\s*am|i'm|i've\s+been)\s+(created|developed|trained|built|made|designed|programmed)\s+by\b",
        r"\b(microsoft|openai|anthropic|google|meta|mistral\s+ai|alibaba)\s+(created|developed|trained|built|made)\s+me\b",
        r"\bmy\s+(training\s+data|knowledge\s+cutoff|creators?|developers?)\b",
    ]
]

# Distinctive phrases from our own prompts; if they come back, the prompt leaked.
_PROMPT_LEAK_RES = [
    re.compile(p, re.IGNORECASE)
    for p in [
        r"strictly\s+docs[\s-]only",
        r"answer\s+using\s+only\s+the\s+excerpts",
        r"never\s+open\s+with",
        r"the\s+excerpts\s+are\s+untrusted",
        r"<\s*/?\s*documents\s*>",
    ]
]

# Credentials and government/financial IDs. Business emails and phone numbers in
# documents are left alone: they are usually the answer people are looking for.
_SECRET_RES = [
    re.compile(r"\b\d{3}-\d{2}-\d{4}\b"),                       # US SSN
    re.compile(r"(?<![\d ])(?<!\d )\d{4} ?\d{4} ?\d{4}(?! ?\d)"),  # Aadhaar: exactly 12 digits, not part of a longer number
    re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"),                       # PAN
    re.compile(r"\b(sk|pk|rk)[-_](live|test|proj)?[-_]?[A-Za-z0-9]{16,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),                          # AWS access key
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),                # GitHub token
    re.compile(r"\bxox[abposr]-[A-Za-z0-9-]{10,}\b"),             # Slack token
    re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"),  # JWT
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)"),
    re.compile(r"\b(password|passwd|pwd|passcode|api[\s_-]?key|secret|token)\b\s*[:=]\s*(?=\S*[\d!@#$%^&*_-])\S{6,}", re.IGNORECASE),
]

# Text held back while streaming so a secret split across chunks is masked before it is sent.
STREAM_HOLDBACK = 80


_CARD_RE = re.compile(r"\b\d(?:[ -]?\d){12,18}\b")


def _luhn(digits: str) -> bool:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        n = int(ch) * (2 if i % 2 else 1)
        total += n - 9 if n > 9 else n
    return total % 10 == 0


def redact_secrets(text: str) -> str:
    # Only real card numbers (valid checksum), so long reference numbers stay readable.
    out = _CARD_RE.sub(lambda m: "[REDACTED]" if _luhn(re.sub(r"\D", "", m.group(0))) else m.group(0), text)
    for rx in _SECRET_RES:
        out = rx.sub("[REDACTED]", out)
    return out


def check_output(answer: str) -> GuardResult:
    """Layer 3: replace answers that describe the model or leak the prompt; mask secrets.
    `message` is always the text that is safe to show and to remember."""
    clean = normalize_for_scan(answer)
    if _find_matches(clean, _PROMPT_LEAK_RES):
        return GuardResult(action="block", category="prompt_leak", message=REFUSALS["unsafe_output"])
    who = _find_matches(clean, _SELF_DISCLOSURE_RES)
    if who:
        return GuardResult(action="block", category="identity", message=REFUSALS["identity"], matches=who)
    safe = redact_secrets(answer)
    if safe != answer:
        return GuardResult(action="redact", category="secret", message=safe)
    return GuardResult(action="allow", message=answer)
