"""
Document processing service for extracting text from various file formats.
"""

import os
import re
from pathlib import Path
from typing import List, Dict, Any
from dataclasses import dataclass

from langchain.text_splitter import RecursiveCharacterTextSplitter


@dataclass
class DocumentChunk:
    """Represents a chunk of processed document."""
    content: str
    metadata: Dict[str, Any]
    chunk_index: int


class DocumentProcessor:
    """Process various document formats and extract text chunks."""

    VALID_PDF_EXTRACTORS = ("pymupdf", "pypdf")

    def __init__(
        self,
        chunk_size: int = 1500,
        chunk_overlap: int = 300,
        pdf_extractor: str = "pymupdf",
    ):
        if pdf_extractor not in self.VALID_PDF_EXTRACTORS:
            raise ValueError(
                f"Unknown pdf_extractor={pdf_extractor!r}. "
                f"Valid options: {', '.join(self.VALID_PDF_EXTRACTORS)}"
            )
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.pdf_extractor = pdf_extractor
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
            length_function=len,
            # Table-aware order: keep markdown pipe-rows and page markers
            # together before falling back to sentences/words.
            separators=["\n\n", "\n|", "\n", ". ", "| ", " ", ""]
        )
    
    def health_check(self) -> str:
        """Check if the processor is healthy."""
        return f"healthy (pdf_extractor: {self.pdf_extractor})"
    
    def process_file(self, file_path: str, doc_id: str) -> List[DocumentChunk]:
        """
        Process a file and extract text chunks.
        
        Args:
            file_path: Path to the file
            doc_id: Unique document ID
            
        Returns:
            List of DocumentChunk objects
        """
        file_ext = Path(file_path).suffix.lower()
        
        if file_ext == '.pdf':
            text = self._extract_pdf(file_path)
        elif file_ext == '.docx':
            text = self._extract_docx(file_path)
        elif file_ext in ['.txt', '.md']:
            text = self._extract_text(file_path)
        else:
            raise ValueError(f"Unsupported file format: {file_ext}")
        
        # Clean and chunk the text
        cleaned_text = self._clean_text(text)
        chunks = self._create_chunks(cleaned_text, doc_id, file_path)
        
        return chunks
    
    def _extract_pdf(self, file_path: str) -> str:
        """Extract text from PDF file using the configured extractor flag."""
        if self.pdf_extractor == "pymupdf":
            return self._extract_pdf_pymupdf(file_path)
        return self._extract_pdf_pypdf(file_path)

    def _extract_pdf_pymupdf(self, file_path: str) -> str:
        """Extract text from PDF file with PyMuPDF (MuPDF C engine)."""
        try:
            import pymupdf

            doc = pymupdf.open(file_path)
            text_parts = []

            for page_num, page in enumerate(doc, 1):
                page_text = page.get_text("text")
                if page_text.strip():
                    text_parts.append(f"[Page {page_num}]\n{page_text}")

            doc.close()
            return "\n\n".join(text_parts)

        except Exception as e:
            raise Exception(f"Failed to extract PDF (pymupdf): {str(e)}")

    def _extract_pdf_pypdf(self, file_path: str) -> str:
        """Extract text from PDF file with pypdf (pure Python)."""
        try:
            from pypdf import PdfReader

            reader = PdfReader(file_path)
            text_parts = []

            for page_num, page in enumerate(reader.pages, 1):
                page_text = page.extract_text()
                if page_text.strip():
                    text_parts.append(f"[Page {page_num}]\n{page_text}")

            return "\n\n".join(text_parts)

        except Exception as e:
            raise Exception(f"Failed to extract PDF (pypdf): {str(e)}")
    
    def _extract_docx(self, file_path: str) -> str:
        """Extract text from DOCX file."""
        try:
            from docx import Document
            
            doc = Document(file_path)
            text_parts = []
            
            # Extract paragraphs
            for para in doc.paragraphs:
                if para.text.strip():
                    text_parts.append(para.text)
            
            # Extract tables
            for table in doc.tables:
                for row in table.rows:
                    row_text = [cell.text for cell in row.cells]
                    text_parts.append(" | ".join(row_text))
            
            return "\n\n".join(text_parts)
            
        except Exception as e:
            raise Exception(f"Failed to extract DOCX: {str(e)}")
    
    def _extract_text(self, file_path: str) -> str:
        """Extract text from plain text file."""
        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                return f.read()
        except UnicodeDecodeError:
            # Try with different encoding
            with open(file_path, 'r', encoding='latin-1') as f:
                return f.read()
        except Exception as e:
            raise Exception(f"Failed to extract text: {str(e)}")
    
    def _clean_text(self, text: str) -> str:
        """Clean and normalize extracted text while preserving structure.

        Previous version collapsed ALL whitespace (including newlines) into
        single spaces, which destroyed tables, lists, and [Page N] markers.
        This version preserves newlines and pipe-table structure.
        """
        # Normalize line endings and strip null bytes first
        text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")

        # Collapse horizontal whitespace (spaces/tabs) but keep newlines
        text = re.sub(r"[ \t\u00a0]+", " ", text)
        # Strip trailing spaces on each line
        text = "\n".join(line.rstrip() for line in text.split("\n"))

        # Collapse 3+ blank lines to a double newline (paragraph break)
        text = re.sub(r"\n{3,}", "\n\n", text)

        return text.strip()
    
    def _create_chunks(
        self, 
        text: str, 
        doc_id: str, 
        file_path: str
    ) -> List[DocumentChunk]:
        """Split text into table-aware chunks with retrieval metadata."""
        filename = Path(file_path).name
        
        # Split text into chunks
        texts = self.text_splitter.split_text(text)
        
        chunks = []
        is_pdf = Path(file_path).suffix.lower() == ".pdf"
        current_page = 1
        for i, chunk_text in enumerate(texts):
            # Track last [Page N] marker seen so each chunk knows its page.
            for m in re.finditer(r"\[Page (\d+)\]", chunk_text):
                current_page = int(m.group(1))
            has_table = "|" in chunk_text or re.search(
                r"^\s*\|.*\|\s*$", chunk_text, re.MULTILINE
            ) is not None
            metadata = {
                "doc_id": doc_id,
                "filename": filename,
                "chunk_index": i,
                "total_chunks": len(texts),
                "source": file_path,
                # Tracks which PDF extractor produced this chunk so a
                # later extractor-flag switch can warn about stale vectors.
                "extractor": self.pdf_extractor if is_pdf else "native",
                # New retrieval metadata for hybrid search + filtering.
                "page_no": current_page,
                "has_table": has_table,
            }
            
            chunks.append(DocumentChunk(
                content=chunk_text,
                metadata=metadata,
                chunk_index=i
            ))
        
        return chunks
    
    def get_file_info(self, file_path: str) -> Dict[str, Any]:
        """Get information about a file."""
        path = Path(file_path)
        
        return {
            "filename": path.name,
            "extension": path.suffix.lower(),
            "size_bytes": path.stat().st_size if path.exists() else 0,
            "exists": path.exists()
        }