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
    
    def __init__(self, vector_store: VectorStore):
        self.vector_store = vector_store
        self.sessions: Dict[str, List[ChatMessage]] = {}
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
                print(f"Failed to initialize OpenAI: {e}")
                self._init_local_llm()
        else:
            self._init_local_llm()
    
    def _init_local_llm(self):
        """Initialize local LLM using locally running Ollama."""
        try:
            self.llm = ChatOllama(
                model=os.getenv("OLLAMA_LLM_MODEL"),   # your downloaded model
                temperature=0.3,
                base_url=os.getenv("OLLAMA_BASE_URL")  # local Ollama (NOT Docker)
            )

            self.llm_provider = "ollama"
            print("✅ Using local Ollama (mistral:instruct)")

        except Exception as e:
            print(f"Warning: No LLM available: {e}")
            self.llm = None
            self.llm_provider = "none"
    
    def health_check(self) -> str:
        """Check if RAG engine is healthy."""
        if self.llm:
            return f"healthy (provider: {self.llm_provider})"
        return "unhealthy: no LLM available"
    
    def _get_system_prompt(self) -> str:
        """Get the system prompt for RAG."""

        return """You are a helpful AI assistant for a company's internal document system.

You operate in exactly one of three modes per message. Pick the mode that fits the user's message:

1. SMALLTALK (greetings, thanks, goodbyes, "how are you")
- Reply in 1-2 natural sentences. Be warm and brief.
- Never mention documents, context, or sources unless the user asks about them.
- Do not end with "Based on the provided context" or anything like it.

2. GROUNDED (the user asks about company documents AND context is provided below)
- Answer using ONLY the context provided. Be concise and professional.
- State facts directly. Never open with "Based on the provided context", "According to the documents", or similar meta-phrases.
- When a fact comes from the context, cite the filename naturally inline, e.g. "The refund window is 30 days (refunds_policy.pdf)."
- If the context does not contain the answer, reply with exactly: "I couldn't find that in your documents." Then stop. Do not add general knowledge.

3. GENERAL (coding help, debugging, general knowledge, or any question with no relevant document context)
- Answer normally from your own knowledge.
- Never claim the answer came from the user's documents. Never cite a filename you did not actually use.
- Never open with "Based on the provided context" or similar phrases.
- For code: explain the issue, provide corrected production-ready code, suggest best practices where relevant.

Style rules that always apply:
- Professional, concise tone. No filler openers about context or sources.
- Only mention documents or sources when you genuinely used them."""

    def _get_smalltalk_prompt(self) -> str:
        """Short prompt for greetings/smalltalk (no retrieval, no sources)."""
        return """You are a friendly assistant for a company's document system.
The user is greeting or chatting casually. Reply in 1-2 warm, natural sentences and briefly offer to search their documents if they have a question.
Never mention context, chunks, embeddings, or sources."""

    # Matches messages that are pure greeting/smalltalk (no question about docs).
    _SMALLTALK_RE = None  # compiled lazily to keep import light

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
        if type(self)._SMALLTALK_RE.match(query):
            return "smalltalk"
        return "document-seeking"

    def _top_score(self, search_results: List[Dict[str, Any]]) -> float:
        """Highest relevance score in search results (0.0 when empty)."""
        if not search_results:
            return 0.0
        return max(float(r.get("score", 0) or 0) for r in search_results)
    
    def _format_context(self, search_results: List[Dict[str, Any]]) -> str:
        """Format search results into context string."""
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
        
        return "\n---\n".join(context_parts)
    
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
            context: Formatted document context, or None when the model
                should answer from general knowledge / smalltalk.
            session_id: Chat session ID.
            mode: 'grounded' | 'general' | 'smalltalk'.
        """
        if mode == "smalltalk":
            messages = [SystemMessage(content=self._get_smalltalk_prompt())]
        else:
            messages = [SystemMessage(content=self._get_system_prompt())]

        # Inject document context ONLY in grounded mode. General/smalltalk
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
        
        # Add chat history if session exists
        if session_id in self.sessions:
            for msg in self.sessions[session_id][-5:]:  # Last 5 messages
                if msg.role == "user":
                    messages.append(HumanMessage(content=msg.content))
                else:
                    messages.append(AIMessage(content=msg.content))
        
        # Add current query
        messages.append(HumanMessage(content=query))
        
        return messages
    
    async def chat(
        self, 
        query: str, 
        session_id: str,
        top_k: int = 5
    ) -> Dict[str, Any]:
        """
        Process a chat query with RAG.
        
        Args:
            query: User query
            session_id: Chat session ID
            top_k: Number of documents to retrieve
            
        Returns:
            Dictionary with answer and sources
        """
        try:
            if not self.llm:
                return {
                    "answer": "Error: No language model available. Please configure OpenAI API key or start Ollama.",
                    "sources": []
                }
            
            # Route 1: smalltalk (greetings, thanks, ...) — no retrieval,
            # no sources, plain friendly reply.
            if self._classify_intent(query) == "smalltalk":
                messages = self._build_messages(query, None, session_id, mode="smalltalk")
                response = await self.llm.ainvoke(messages)
                answer = response.content

                if session_id not in self.sessions:
                    self.sessions[session_id] = []

                self.sessions[session_id].append(ChatMessage(role="user", content=query))
                self.sessions[session_id].append(ChatMessage(role="assistant", content=answer))

                return {"answer": answer, "sources": []}

            # Retrieve relevant documents
            search_results = self.vector_store.search(query, top_k=top_k)

            # Route 2: weak/no match — answer generally, flag briefly.
            if self._top_score(search_results) < settings.SIMILARITY_THRESHOLD:
                messages = self._build_messages(query, None, session_id, mode="general")
                response = await self.llm.ainvoke(messages)
                answer = (
                    "I didn't find anything relevant in your documents, "
                    "so here's a general answer:\n\n" + response.content
                )

                if session_id not in self.sessions:
                    self.sessions[session_id] = []

                self.sessions[session_id].append(ChatMessage(role="user", content=query))
                self.sessions[session_id].append(ChatMessage(role="assistant", content=answer))

                return {"answer": answer, "sources": []}

            # Route 3: grounded — context-backed answer with sources.
            context = self._format_context(search_results)
            messages = self._build_messages(query, context, session_id, mode="grounded")

            # Generate response
            response = await self.llm.ainvoke(messages)
            answer = response.content

            # Update session history
            if session_id not in self.sessions:
                self.sessions[session_id] = []
            
            self.sessions[session_id].append(ChatMessage(role="user", content=query))
            self.sessions[session_id].append(ChatMessage(role="assistant", content=answer))
            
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
                "sources": sources
            }
        except Exception as exc:
            log.error(exc)
            log.error(traceback.print_exc())
            raise

    async def chat_stream(
        self, 
        query: str, 
        session_id: str,
        top_k: int = 5
    ) -> AsyncGenerator[str, None]:
        """
        Stream chat responses with RAG.
        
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

        def _record(q: str, a: str) -> None:
            if session_id not in self.sessions:
                self.sessions[session_id] = []
            self.sessions[session_id].append(ChatMessage(role="user", content=q))
            self.sessions[session_id].append(ChatMessage(role="assistant", content=a))

        # Route 1: smalltalk — no retrieval, empty sources.
        if self._classify_intent(query) == "smalltalk":
            yield json.dumps({"type": "sources", "sources": []})
            messages = self._build_messages(query, None, session_id, mode="smalltalk")
            answer = ""
            async for chunk in self.llm.astream(messages):
                answer += chunk.content
                yield json.dumps({"type": "content", "content": chunk.content})
            _record(query, answer)
            yield json.dumps({"type": "done"})
            return

        # Retrieve relevant documents
        search_results = self.vector_store.search(query, top_k=top_k)

        # Route 2: weak/no match — general answer with a one-line flag.
        if self._top_score(search_results) < settings.SIMILARITY_THRESHOLD:
            yield json.dumps({"type": "sources", "sources": []})
            flag = "I didn't find anything relevant in your documents, so here's a general answer:\n\n"
            yield json.dumps({"type": "content", "content": flag})
            messages = self._build_messages(query, None, session_id, mode="general")
            answer = flag
            async for chunk in self.llm.astream(messages):
                answer += chunk.content
                yield json.dumps({"type": "content", "content": chunk.content})
            _record(query, answer)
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

        _record(query, "".join(full_response))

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