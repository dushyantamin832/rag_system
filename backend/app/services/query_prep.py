"""Query preparation for hybrid retrieval: normalize + exact-term extraction.

Free/local only — no paid LLM or paid NER. Optional rewrite via local
Ollama is gated behind settings.ENABLE_LOCAL_REWRITE (default off).
"""

import re
from typing import List

# Matches codes/IDs like INV-123, PO-2024-001, SKU_AB12, quoted phrases,
# ALL-CAPS acronyms (2+ chars), and long digit runs.
_CODE_RE = re.compile(r"\b[A-Za-z]{1,}[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*\b")
_QUOTED_RE = re.compile(r'"([^"]{2,})"|\'([^\']{2,})\'')
_ACRONYM_RE = re.compile(r"\b[A-Z]{2,}(?:s)?\b")
_WS_RE = re.compile(r"\s+")

# Common stopwords excluded from BM25 scoring and lexical-bypass checks
# so queries like "What is AI?" don't ground on docs merely containing "is".
STOPWORDS = frozenset({
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "what", "whats", "which", "who", "whom", "whose", "when", "where",
    "why", "how", "do", "does", "did", "can", "could", "should", "would",
    "will", "shall", "may", "might", "must", "of", "in", "on", "at",
    "to", "for", "with", "by", "from", "about", "as", "into", "and",
    "or", "but", "if", "then", "than", "so", "such", "it", "its",
    "this", "that", "these", "those", "i", "you", "we", "they", "he",
    "she", "me", "my", "your", "our", "please", "tell", "give", "show",
})


def normalize_query(query: str) -> str:
    """Lowercase, strip, collapse whitespace — safe for both branches."""
    return _WS_RE.sub(" ", query.strip().lower())


def tokenize(text: str) -> List[str]:
    """Word tokens minus stopwords (keeps numbers/codes for BM25)."""
    return [t for t in re.findall(r"[a-z0-9]+", text.lower())
            if t not in STOPWORDS and len(t) >= 2]


def content_tokens(query: str) -> List[str]:
    """Non-stopword query tokens used for lexical-bypass decisions."""
    return tokenize(query)


def extract_exact_terms(query: str) -> List[str]:
    """Pull verbatim terms that dense embeddings dilute: codes, IDs,
    quoted phrases, acronyms. Used for pin-to-top exact-match boost."""
    terms: List[str] = []
    for m in _QUOTED_RE.finditer(query):
        phrase = (m.group(1) or m.group(2) or "").strip()
        if phrase:
            terms.append(phrase)
    for m in _CODE_RE.finditer(query):
        terms.append(m.group(0))
    for m in _ACRONYM_RE.finditer(query):
        if m.group(0) not in terms:
            terms.append(m.group(0))
    # De-dupe preserving order, drop 1-char noise
    seen = set()
    out = []
    for t in terms:
        key = t.lower()
        if len(key) >= 2 and key not in seen:
            seen.add(key)
            out.append(t)
    return out
