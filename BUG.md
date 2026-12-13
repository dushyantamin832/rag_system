# BUG.md

Bug tracker for VYAS. New bugs go in **Pending**; move the row to **Fixed** with the commit hash once verified.

## Pending

| ID | Area | Symptom | Root cause | Planned fix |
|---|---|---|---|---|
| B-01 | Upload | Crafted filename can write outside `uploads/` | `file.filename` used directly in the path | `Path(filename).name` |
| B-02 | Upload | Files of any size accepted | `MAX_FILE_SIZE` never enforced | 413 over the limit |
| B-03 | Metrics | Vote or judge refine deletes history older than 500 records | `_persist_ring` rewrites JSONL from the ring | Append-only patches, or full-file rewrite |
| B-04 | Chat stream | Accuracy differs from `/chat` | Scores use 200-char previews, not full contexts | Pass full contexts internally |
| B-05 | Logging | Traceback logged as `None` | `log.error(traceback.print_exc())` | `log.exception` |
| B-06 | Chat API | `top_k` unbounded | No validation | `Field(ge=1, le=10)` |
| B-07 | Docker | Production runs with `--reload` | Dockerfile CMD | Remove flag |
| B-08 | Docker | `VITE_API_URL` env has no effect | Vite reads it at build time only | Pass as build arg |
| B-09 | Frontend build | Dev inspector stamps attributes on every DOM node | `kimi-plugin-inspect-react` in `vite.config.ts` | Remove plugin |
| B-10 | Logging | Debug leftovers in chat/upload logs | Stray `log.info` calls | Delete |
| B-11 | Security | CORS `*` with credentials | Hardcoded in `main.py` | `CORS_ORIGINS` setting |
| B-12 | Deploy | `deploy.sh` refuses to run without an OpenAI key | Stale OpenAI-first checks | Remove the checks |

## Deferred (design decisions, not scheduled)

| ID | Area | Issue | Why deferred |
|---|---|---|---|
| D-01 | Sessions | In-memory; lost on restart, single worker only | Needs Redis or a persistent store |
| D-02 | LLM provider | No fallback or timeout if Ollama is unreachable | Design decision |
| D-03 | Dependencies | langchain 0.1.x, chromadb 0.4.x pinned | Upgrade needs compatibility pass |
| D-04 | Security | No authentication on any endpoint, including metrics reset and document delete | Out of scope for this revamp |

## Fixed

| ID | Area | Symptom | Fix |
|---|---|---|---|
| F-01 | Ingestion | Chunk size settings ignored | `CHUNK_SIZE`/`CHUNK_OVERLAP` passed to `DocumentProcessor` |
| F-02 | Chat | `chat()` swallowed exceptions | `except` re-raises |
| F-03 | Logging | Emoji prints and `print` calls | Replaced with `log.*` |
| F-04 | Documents | Delete left uploaded files | Removes `{doc_id}_*` files |
| F-05 | Documents | No processing status or upload date | Stored in metadata |
| F-06 | Packaging | `init .py` filenames | Renamed to `__init__.py` |
| F-07 | Config | `test_enev` hostname mismatch | Corrected to `ollama:11434` |
| F-08 | Frontend | Streaming endpoint unused | SSE consumed with blocking fallback |
| F-09 | Docs | README said OpenAI | Rewritten, Ollama default |
| F-10 | Docker | macOS `node_modules` copied over the Linux install in the frontend image | Added `frontend/.dockerignore` |
| F-11 | Tooling | `make test` ran host Python | Runs inside `rag-backend` |
