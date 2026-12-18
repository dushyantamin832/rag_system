# BUG.md

Bug tracker for VYAS. New bugs go in **Pending**; move the row to **Fixed** with the commit hash once verified.

## Pending

| ID | Area | Symptom | Root cause | Planned fix |
|---|---|---|---|---|
| B-23 | Answers | Model can cite a file that does not exist (asked about parental leave with only `company-handbook.md` loaded, the answer cited `parental_leave_policy.pdf`; the fact itself was right) | The LLM writes the citation freely; nothing checks it against the retrieved sources | Check cited names against the sources' filenames after generation, or add the citation from the sources instead of asking the model |

## Deferred (design decisions, not scheduled)

| ID | Area | Issue | Why deferred |
|---|---|---|---|
| D-01 | Sessions | In-memory; lost on restart, single worker only | Needs Redis or a persistent store |
| D-02 | LLM provider | No fallback or timeout if Ollama is unreachable | Design decision |
| D-03 | Dependencies | langchain 0.1.x, chromadb 0.4.x pinned | Upgrade needs compatibility pass |
| D-05 | Privacy | Source passages and answers reach the browser without PII redaction | The redaction regex also blanks timestamps and long numbers in technical docs |
| D-06 | Privacy | Saved passages stay in `metrics.jsonl` after their document is deleted | Cleared by Reset dashboard; no per-document purge |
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
| B-01 | Upload | Crafted filename can write outside `uploads/` | Basename only (2fadffa) |
| B-02 | Upload | Files of any size accepted | 413 over `MAX_FILE_SIZE` (checked after multipart spooling) (2fadffa) |
| B-03 | Metrics | Vote or judge refine deletes history older than 500 records | Append-only patch lines, merged on load (2fadffa) |
| B-04 | Chat stream | Accuracy differs from `/chat` | Engine passes full contexts to the route (2fadffa) |
| B-05 | Logging | Traceback logged as `None` | `log.exception` (2fadffa) |
| B-06 | Chat API | `top_k` unbounded | `ge=1, le=10` (2fadffa) |
| B-07 | Docker | Production runs with `--reload` | Flag removed (2fadffa) |
| B-10 | Logging | Debug leftovers in chat/upload logs | Deleted (2fadffa) |
| B-11 | Security | CORS `*` with credentials | `CORS_ORIGINS` setting (2fadffa) |
| B-12 | Deploy | `deploy.sh` refuses to run without an OpenAI key | Checks removed, uses `docker compose` (2fadffa) |
| B-13 | Ops | `make reset` left deleted text searchable | Also resets BM25 and restarts backend (2fadffa) |
| B-14 | Docker | Both containers always reported unhealthy | Health checks no longer need `curl` or IPv6 (2fadffa) |
| B-15 | Chat stream | LLM failure mid-stream crashed the response | Sends an SSE `error` event (2fadffa) |
| B-17 | Ingestion | BM25-only results showed `{doc_id}_` filenames | Stores original name (re-upload older documents to refresh) (2fadffa) |
| B-08 | Docker | `VITE_API_URL` env had no effect | Passed as a build arg |
| B-09 | Frontend build | Dev inspector in production bundle | Plugin removed |
| B-16 | Frontend | SSE `error` event swallowed | Shown on the answer |
| B-18 | Dashboard | Request count line clipped above 100 (shared % axis) | Own right-hand axis |
| B-19 | Frontend | Delete removed a document with no confirmation | Confirm dialog |
| B-20 | Sources | Passages cut at 200 characters, so answers could not be checked | Full passage sent in `content_preview` (unredacted, as previews already were) |
| B-21 | Copy | "100% accurate" claimed more than the score measures | Chat label now says "grounded" |
| B-22 | Chat | Unsent message lost when visiting the dashboard | Draft held in `useChat` |
