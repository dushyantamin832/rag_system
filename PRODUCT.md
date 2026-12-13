# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Mixed: non-technical employees looking up policies and procedures, and developers or analysts querying technical documents (API and data-feed specs). One UI serves both, so plain language and faithful rendering of code and exact IDs both matter.

## Product Purpose
Employees upload company documents and ask questions about them. An admin checks answers on the dashboard against the passages retrieved for each request. Success means answers are correct and an admin can show why.

## Positioning
Answers come only from the uploaded documents, on local models. When the documents do not contain the answer, VYAS says so instead of guessing.

## Operating Context
Runs locally: React frontend, FastAPI backend, Ollama models. Chat at `/`, accuracy and security dashboard at `/dashboard`.

## Capabilities and Constraints
- Upload PDF, DOCX, TXT, MD with live ingestion progress; delete documents.
- Streaming answers with a grounded percentage and votes; stop mid-stream. Passages are not shown in chat.
- Dashboard: KPIs, charts, request log, guardrail feed, up/down votes, reset.
- Refusal copy in `guardrails.py` and `rag_engine.py` is locked.
- API paths, response shapes and the SSE contract do not change.
- No paid APIs. No authentication.

## Brand Commitments
Name: "VYAS — A Knowledge Navigator". The dashboard keeps its current layout structure and may be restyled. Nothing else visual is binding.

## Evidence on Hand
Real content: `sample-documents/company-handbook.md` and an uploaded data-feed authentication PDF. No testimonials, benchmarks or customers; do not invent any.

## Product Principles
- Verification is the admin's job: each logged request opens with its answer and passages together. Chat stays uncluttered.
- Never imply more certainty than the system has.
- A refusal is a correct result, not an error.
- One UI for both audiences; technical detail is available without dominating.

## Accessibility & Inclusion
No formal standard set. Keep keyboard operation, visible focus and announced streaming.
