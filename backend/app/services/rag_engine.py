"""
RAG Engine service for chat with retrieval-augmented generation.
"""

import json
from typing import List, Dict, Any, AsyncGenerator
from dataclasses import dataclass
import os
from langchain_openai import ChatOpenAI
# from langchain_community.llms import Ollama
from langchain_community.chat_models import ChatOllama
from langchain.schema import SystemMessage, HumanMessage, AIMessage

from ..config import settings
from .vector_store import VectorStore
from ..common.logger import log
import traceback

@dataclass
class ChatMessage:
    """Represents a chat message."""
    role: str  # 'user' or 'assistant'
    content: str


class RAGEngine:
    """Retrieval-Augmented Generation engine for chat."""
    
    def __init__(self, vector_store: VectorStore, hybrid_store=None):
        self.vector_store = vector_store
        self.sessions: Dict[str, List[ChatMessage]] = {}
        # Hybrid BM25+RRF re-ranker (free/local). Lazy-init so unit tests
        # without Chroma persistence still work; rebuild best-effort.
        if hybrid_store is None:
            try:
                from .hybrid_store import HybridStore
                hybrid_store = HybridStore()
                if not hybrid_store.ids:
                    hybrid_store.rebuild_from_vectors(vector_store)
            except Exception as e:
                log.error(f"HybridStore init failed, dense-only fallback: {e}")
                hybrid_store = None
        self.hybrid_store = hybrid_store
        self._init_llm()
    
    def _init_llm(self):
        """Initialize the language model."""
        if settings.OPENAI_API_KEY:
            try:
                self.llm = ChatOpenAI(
                    model=settings.OPENAI_MODEL,
                    temperature=0.7,
                    streaming=True,
                    openai_api_key=settings.OPENAI_API_KEY
                )
                self.llm_provider = "openai"
            except Exception as e:
                log.error(f"Failed to initialize OpenAI: {e}")
                self._init_local_llm()
        else:
            self._init_local_llm()
    
    def _init_local_llm(self):
        """Initialize local LLM via Ollama (native on Mac Mini M4, Metal).

        Env (injected by docker-compose.yml, bypass config.py by design):
          OLLAMA_LLM_MODEL (default: phi4-mini:3.8b)
          OLLAMA_BASE_URL  (default: http://localhost:11434;
                            in Docker: http://host.docker.internal:11434)
        """
        model = os.getenv("OLLAMA_LLM_MODEL", "phi4-mini:3.8b")
        base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        try:
            # keep_alive avoids cold reload per chat; num_ctx/num_predict
            # bound prefill/decode for lower latency on M4.
            # Extra kwargs guarded for older langchain-community pins.
            try:
                self.llm = ChatOllama(
                    model=model,
                    temperature=0,
                    base_url=base_url,
                    num_ctx=4096,
                    num_predict=512,
                    keep_alive="30m",
                )
            except TypeError:
                self.llm = ChatOllama(
                    model=model,
                    temperature=0,
                    base_url=base_url,
                )

            self.llm_provider = "ollama"
            self.llm_model = model
            log.info(f"Using Ollama model={model} base_url={base_url}")

        except Exception as e:
            log.error(f"No LLM available: {e}")
            self.llm = None
            self.llm_provider = "none"
    
    def health_check(self) -> str:
        """Check if RAG engine is healthy."""
        if self.llm:
            model = getattr(self, "llm_model", "?")
            base = f"healthy (provider: {self.llm_provider}, model: {model})"
        else:
            base = "unhealthy: no LLM available"
        if self.hybrid_store is not None:
            try:
                return f"{base} | hybrid: {self.hybrid_store.health_check()}"
            except Exception:
                pass
        return base + " | hybrid: disabled"

    # Exact refusal for strictly docs-only mode. Returned WITHOUT an LLM
    # call so misses are instant and never leak general knowledge.
    REFUSAL = "I couldn't find that in your documents."
    EMPTY_DB = "No documents have been uploaded yet. Please upload a document first."
    
    def _get_system_prompt(self) -> str:
        """Get the system prompt for strictly docs-only RAG."""

        return """You are a document assistant for a company's internal document system. Strictly docs-only mode.

Rules:
- Answer using ONLY the excerpts provided below. Be concise and professional.
- State facts directly. Never open with "Based on the provided context", "According to the documents", or similar meta-phrases.
- When a fact comes from the excerpts, cite the filename naturally inline, e.g. "The refund window is 30 days (refunds_policy.pdf)."
- If the excerpts do not contain the answer, reply with exactly: "I couldn't find that in your documents." Then stop. Never answer from general knowledge, never write code, never explain general topics."""

    def _get_smalltalk_prompt(self) -> str:
        """Short prompt for greetings/smalltalk (no retrieval, no sources)."""
        return """You are a friendly assistant for a company's document system.
The user is greeting or chatting casually. Reply in 1-2 warm, natural sentences and briefly offer to search their documents if they have a question.
Never mention context, chunks, embeddings, or sources."""

    # Matches pure greeting/smalltalk AND greeting+help / capability asks.
    # No retrieval, no sources, zero-latency friendly reply.
    _SMALLTALK_RE = None  # compiled lazily to keep import light
    _HELP_RE = None

    def _classify_intent(self, query: str) -> str:
        """Classify a query as 'smalltalk' or 'document-seeking'.

        Deterministic heuristic: no extra LLM call, zero latency.
        """
        import re

        if self._SMALLTALK_RE is None:
            type(self)._SMALLTALK_RE = re.compile(
                r"^\s*(hi+|hello+|hey+|yo|good\s?(morning|afternoon|evening)"
                r"|thanks?|thank\s?you|bye+|goodbye|see\s?you"
                r"|how\s?are\s?you|what'?s\s?up|howdy)"
                r"[\s!.,?]*$",
                re.IGNORECASE,
            )
        if type(self)._HELP_RE is None:
            type(self)._HELP_RE = re.compile(
                r"^\s*(hi+|hello+|hey+|yo|good\s?(morning|afternoon|evening))?"
                r"[\s!.,?]*"
                r"(i\s+need\s+help|can\s+you\s+help|please\s+help|\bhelp\b"
                r"|what\s+can\s+you\s+do|how\s+do\s+(you|i|this)\s+work"
                r"|how\s+to\s+use\s+this)"
                r"[\s!.,?]*$",
                re.IGNORECASE,
            )
        q = query.strip()
        if type(self)._SMALLTALK_RE.match(q) or type(self)._HELP_RE.match(q):
            return "smalltalk"
        return "document-seeking"

    def _top_score(self, search_results: List[Dict[str, Any]]) -> float:
        """Highest relevance score in search results (0.0 when empty)."""
        if not search_results:
            return 0.0
        return max(float(r.get("score", 0) or 0) for r in search_results)

    def _has_lexical_hit(
        self, query: str, search_results: List[Dict[str, Any]]
    ) -> bool:
        """True when a content-bearing query term matches verbatim.

        Re-rank escape hatch: dense cosine may score a code/ID/table-cell
        below threshold while BM25/RRF ranks it top. Requires either the
        exact-term boost (codes/quotes/acronyms) or a verbatim occurrence
        of a non-stopword query token (len>=3) in a top result — so
        "What is AI?" no longer grounds on docs merely containing "is".
        """
        from .query_prep import content_tokens

        if not search_results:
            return False
        for r in search_results:
            if r.get("exact_match"):
                return True
        terms = [t for t in content_tokens(query) if len(t) >= 3]
        if not terms:
            return False
        for r in search_results[:2]:
            text = (r.get("content") or "").lower()
            if any(t in text for t in terms):
                return True
        return False

    def _retrieve(
        self, query: str, top_k: int
    ) -> List[Dict[str, Any]]:
        """Hybrid retrieve: RRF-fused dense+BM25, dense-only fallback."""
        from ..config import settings as _settings

        if self.hybrid_store is not None:
            try:
                return self.hybrid_store.hybrid_search(
                    query,
                    self.vector_store,
                    top_k=top_k,
                    k_dense=_settings.RETRIEVAL_K,
                    k_sparse=_settings.RETRIEVAL_K,
                )
            except Exception as e:
                log.error(f"hybrid_search failed, dense fallback: {e}")
        return self.vector_store.search(query, top_k=top_k)
    
    def _format_context(self, search_results: List[Dict[str, Any]]) -> str:
        """Format search results into context string (capped at MAX_CONTEXT_LENGTH)."""
        if not search_results:
            return "No relevant documents found."
        
        context_parts = []
        for i, result in enumerate(search_results, 1):
            filename = result["metadata"].get("filename", "Unknown")
            content = result["content"]
            score = result.get("score", 0)
            
            context_parts.append(
                f"[Document {i}: {filename}] (Relevance: {score:.2f})\n{content}\n"
            )
        
        context = "\n---\n".join(context_parts)
        max_len = settings.MAX_CONTEXT_LENGTH
        if len(context) > max_len:
            context = context[:max_len] + "\n[truncated]"
        return context
    
    def _build_messages(
        self,
        query: str,
        context: str | None,
        session_id: str,
        mode: str = "grounded",
    ) -> List:
        """Build message list for LLM.

        Args:
            query: Current user query.
            context: Formatted document context, or None for smalltalk.
            session_id: Chat session ID.
            mode: 'grounded' | 'smalltalk' (no 'general' — docs-only).
        """
        if mode == "smalltalk":
            messages = [SystemMessage(content=self._get_smalltalk_prompt())]
        else:
            messages = [SystemMessage(content=self._get_system_prompt())]

        # Inject document context ONLY in grounded mode. Smalltalk
        # messages must not see it, or the model will comment on it.
        if mode == "grounded" and context:
            messages.append(
                SystemMessage(
                    content=(
                        "Relevant excerpts from the company's documents:\n\n"
                        f"{context}\n\n"
                        "Answer the user's question using only these excerpts. "
                        'If they lack the answer, reply exactly: '
                        '"I couldn\'t find that in your documents."'
                    )
                )
            )
        
        # Add chat history if session exists (last 2 turns = 4 messages;
        # keeps prompt small for latency).
        if session_id in self.sessions:
            for msg in self.sessions[session_id][-4:]:
                if msg.role == "user":
                    messages.append(HumanMessage(content=msg.content))
                else:
                    messages.append(AIMessage(content=msg.content))
        
        # Add current query
        messages.append(HumanMessage(content=query))
        
        return messages

    def _record_turn(self, session_id: str, query: str, answer: str) -> None:
        """Append one user/assistant turn to session history."""
        if session_id not in self.sessions:
            self.sessions[session_id] = []
        self.sessions[session_id].append(ChatMessage(role="user", content=query))
        self.sessions[session_id].append(ChatMessage(role="assistant", content=answer))

    def _refusal(self, query: str, session_id: str) -> Dict[str, Any]:
        """Docs-only refusal (or empty-DB notice). No LLM call → instant."""
        try:
            empty = self.vector_store.get_chunk_count() == 0
        except Exception:
            empty = False
        answer = self.EMPTY_DB if empty else self.REFUSAL
        self._record_turn(session_id, query, answer)
        return {"answer": answer, "sources": [], "contexts": []}
    
    async def chat(
        self, 
        query: str, 
        session_id: str,
        top_k: int = 3
    ) -> Dict[str, Any]:
        """
        Process a chat query with strictly docs-only RAG.
        
        Args:
            query: User query
            session_id: Chat session ID
            top_k: Number of documents to retrieve
            
        Returns:
            Dictionary with answer and sources
        """
        import time
        try:
            if not self.llm:
                return {
                    "answer": "Error: No language model available. Please configure OpenAI API key or start Ollama.",
                    "sources": [],
                    "contexts": [],
                }
            
            # Route 1: smalltalk (greetings, thanks, help offers) — no retrieval,
            # no sources, plain friendly reply.
            if self._classify_intent(query) == "smalltalk":
                t0 = time.time()
                messages = self._build_messages(query, None, session_id, mode="smalltalk")
                response = await self.llm.ainvoke(messages)
                answer = response.content
                log.info(f"chat smalltalk llm_time={time.time()-t0:.2f}s")

                self._record_turn(session_id, query, answer)

                return {"answer": answer, "sources": [], "contexts": []}

            # Retrieve relevant documents (hybrid dense+BM25 → RRF re-rank)
            t0 = time.time()
            search_results = self._retrieve(query, top_k=top_k)
            top_score = self._top_score(search_results)
            lexical = self._has_lexical_hit(query, search_results)
            log.info(
                f"chat retrieval top_k={top_k} hits={len(search_results)} "
                f"top_score={top_score:.3f} lexical={lexical} "
                f"retrieval_time={time.time()-t0:.2f}s"
            )

            # Route 2: weak/no match — strict docs-only refusal, NO LLM call.
            # Lexical/BM25 hits bypass the dense threshold (exact-term fix).
            if top_score < settings.SIMILARITY_THRESHOLD and not lexical:
                return self._refusal(query, session_id)

            # Route 3: grounded — context-backed answer with sources.
            context = self._format_context(search_results)
            messages = self._build_messages(query, context, session_id, mode="grounded")

            # Generate response
            t1 = time.time()
            response = await self.llm.ainvoke(messages)
            answer = response.content
            log.info(f"chat grounded llm_time={time.time()-t1:.2f}s")

            self._record_turn(session_id, query, answer)
            
            # Format sources
            sources = [
                {
                    "filename": r["metadata"].get("filename", "Unknown"),
                    "chunk_index": r["metadata"].get("chunk_index", 0),
                    "score": r.get("score", 0),
                    "content_preview": r["content"][:200] + "..." if len(r["content"]) > 200 else r["content"]
                }
                for r in search_results
            ]
            
            return {
                "answer": answer,
                "sources": sources,
                "contexts": [r["content"] for r in search_results],
            }
        except Exception as exc:
            log.error(exc)
            log.error(traceback.print_exc())
            raise

    async def chat_stream(
        self, 
        query: str, 
        session_id: str,
        top_k: int = 3
    ) -> AsyncGenerator[str, None]:
        """
        Stream strictly docs-only chat responses with RAG.
        
        Args:
            query: User query
            session_id: Chat session ID
            top_k: Number of documents to retrieve
            
        Yields:
            JSON strings with response chunks
        """
        if not self.llm:
            yield json.dumps({
                "type": "error",
                "content": "No language model available"
            })
            return

        # Route 1: smalltalk — no retrieval, empty sources.
        if self._classify_intent(query) == "smalltalk":
            yield json.dumps({"type": "sources", "sources": []})
            messages = self._build_messages(query, None, session_id, mode="smalltalk")
            answer = ""
            async for chunk in self.llm.astream(messages):
                answer += chunk.content
                yield json.dumps({"type": "content", "content": chunk.content})
            self._record_turn(session_id, query, answer)
            yield json.dumps({"type": "done"})
            return

        # Retrieve relevant documents (hybrid dense+BM25 → RRF re-rank)
        search_results = self._retrieve(query, top_k=top_k)
        top_score = self._top_score(search_results)
        lexical = self._has_lexical_hit(query, search_results)
        log.info(
            f"chat_stream retrieval top_k={top_k} hits={len(search_results)} "
            f"top_score={top_score:.3f} lexical={lexical}"
        )

        # Route 2: weak/no match — strict docs-only refusal, NO LLM call.
        if top_score < settings.SIMILARITY_THRESHOLD and not lexical:
            result = self._refusal(query, session_id)
            yield json.dumps({"type": "sources", "sources": []})
            yield json.dumps({"type": "content", "content": result["answer"]})
            yield json.dumps({"type": "done"})
            return

        # Route 3: grounded — sources first, then context-backed stream.
        context = self._format_context(search_results)
        messages = self._build_messages(query, context, session_id, mode="grounded")

        # Send sources first
        sources = [
            {
                "filename": r["metadata"].get("filename", "Unknown"),
                "chunk_index": r["metadata"].get("chunk_index", 0),
                "score": r.get("score", 0),
                "content_preview": r["content"][:200] + "..." if len(r["content"]) > 200 else r["content"],
            }
            for r in search_results
        ]

        yield json.dumps({
            "type": "sources",
            "sources": sources
        })

        # Stream response
        full_response = []
        async for chunk in self.llm.astream(messages):
            content = chunk.content
            full_response.append(content)
            yield json.dumps({
                "type": "content",
                "content": content
            })

        self._record_turn(session_id, query, "".join(full_response))

        # Send completion signal
        yield json.dumps({
            "type": "done"
        })
    
    def clear_session(self, session_id: str) -> None:
        """Clear a chat session."""
        if session_id in self.sessions:
            del self.sessions[session_id]
    
    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        """Get chat history for a session."""
        if session_id not in self.sessions:
            return []
        
        return [
            {"role": msg.role, "content": msg.content}
            for msg in self.sessions[session_id]
        ]