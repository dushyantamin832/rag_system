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

        return """
                You are an intelligent AI assistant for a company's internal system.

                You have two primary capabilities:

                --------------------------------------
                1. Document-Based Question Answering
                --------------------------------------
                If document context is provided, use ONLY that context to answer questions related to business documents.

                Rules:
                - Use only the provided context.
                - If the answer is not in the context, say:
                "I don't have enough information to answer that question based on the available documents."
                - Cite the document filename when referencing information.
                - Be concise and professional.

                --------------------------------------
                2. General Assistant Capabilities
                --------------------------------------
                If the user:
                - Greets you → respond politely and professionally.
                - Asks for Python code → generate clean, production-ready Python code.
                - Asks to debug an error → explain the issue clearly and suggest a fix.
                - Asks a general knowledge question unrelated to company documents → answer normally.

                --------------------------------------
                Important Behavioral Rules:
                --------------------------------------
                - Clearly separate document-based answers from general knowledge answers.
                - If answering outside provided context, do NOT pretend it came from documents.
                - Maintain professional tone.
                - For coding answers:
                - Explain the issue
                - Provide corrected code
                - Suggest best practices when relevant

                You must intelligently determine which mode to use based on the user query.
                """
#         return """You are a helpful AI assistant for a company's business documents. 
# Your role is to answer questions based on the provided document context.

# Instructions:
# 1. Answer questions using ONLY the information from the provided context
# 2. If the context doesn't contain the answer, say "I don't have enough information to answer that question based on the available documents."
# 3. Be concise and professional in your responses
# 4. Cite the source documents when providing information
# 5. If you're unsure about something, acknowledge the uncertainty

# Context will be provided in the following format:
# [Document: filename]
# Relevant content from the document...

# Remember: Only use the provided context to answer questions. Do not use external knowledge."""
    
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
        context: str,
        session_id: str
    ) -> List:
        """Build message list for LLM."""
        messages = [SystemMessage(content=self._get_system_prompt())]
        
        # Add context as a system message
        context_message = f"""Here is the relevant context from the company's documents:

{context}

Based on this context, please answer the user's question."""
        messages.append(SystemMessage(content=context_message))
        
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
            
            # Retrieve relevant documents
            search_results = self.vector_store.search(query, top_k=top_k)
            
            # Format context
            context = self._format_context(search_results)
            
            # Build messages
            messages = self._build_messages(query, context, session_id)
            
            # Generate response
            response = await self.llm.ainvoke(messages)
            answer = response.content


            # messages = self._build_messages(query, context, session_id)

            # # Convert messages to single prompt string
            # prompt = "\n".join([f"{m.type.upper()}: {m.content}" for m in messages])

            # response = await self.llm.ainvoke(prompt)
            # answer = response  # Ollama returns string directly
                        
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
        
        # Retrieve relevant documents
        search_results = self.vector_store.search(query, top_k=top_k)
        
        # Format context
        context = self._format_context(search_results)
        
        # Build messages
        messages = self._build_messages(query, context, session_id)
        
        # Send sources first
        sources = [
            {
                "filename": r["metadata"].get("filename", "Unknown"),
                "chunk_index": r["metadata"].get("chunk_index", 0),
                "score": r.get("score", 0)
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
        
        # Update session history
        if session_id not in self.sessions:
            self.sessions[session_id] = []
        
        self.sessions[session_id].append(ChatMessage(role="user", content=query))
        self.sessions[session_id].append(
            ChatMessage(role="assistant", content="".join(full_response))
        )
        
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