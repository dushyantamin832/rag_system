# VYAS — Troubleshooting

Symptom → cause → fix. Run all commands from the repo root unless noted. Companion: [USER_GUIDE.md](USER_GUIDE.md) for normal usage.

## Quick health check

```bash
curl -s http://localhost:8000/health | python3 -m json.tool
curl -s http://localhost:3000/ -o /dev/null -w "frontend HTTP %{http_code}\n"
curl -s http://localhost:8000/docs -o /dev/null -w "docs HTTP %{http_code}\n"
docker ps --format "table {{.Names}}\t{{.Status}}"
```

Healthy looks like: `"status": "healthy"`, both HTTP 200s, both containers `Up`.

---

## 1. UI shows old design / no Dashboard button / `/dashboard` looks like chat

**Cause:** your browser is running a cached bundle from before the dashboard shipped. Two compounding reasons seen in practice: (a) a failed Docker build (TypeScript error) silently kept the old image, so the new code never deployed; (b) the old bundle was cached with long-lived immutable headers.

**Fix:**

1. Rebuild and confirm the build actually succeeds (watch for errors, don't trust the tail line):
   ```bash
   docker compose build frontend 2>&1 | tail -5
   docker compose up -d frontend
   ```
2. Verify the new code is served (must print dashboard strings):
   ```bash
   docker exec rag-frontend sh -c 'grep -c "Reset dashboard" /usr/share/nginx/html/assets/*.js'
   ```
3. In the browser: hard refresh (`Cmd+Shift+R` on Mac) or use a private window once. Entry-point caching is now `no-store` (`nginx.conf`), so this class of staleness doesn't recur — but tabs that cached the old page before the fix need one manual eviction.

## 2. Backend container unhealthy / API unreachable

**Cause:** usually Ollama unreachable (embeddings + LLM time out) or a Python import error after a code change.

**Fix:**

```bash
docker compose logs backend | tail -40   # import errors show here on boot
ollama list                              # must show phi4-mini:3.8b + nomic-embed-text
curl -s http://localhost:8000/health
```

- If `phi4-mini`/`nomic-embed-text` are missing: `ollama pull phi4-mini:3.8b && ollama pull nomic-embed-text`, then `docker compose restart backend`.
- If logs show `SyntaxError`/`ImportError`: the offending file didn't pass local checks — fix, rebuild, restart.

## 3. "I couldn't find that in your documents" when the answer is visibly in the file

**Causes, in order of likelihood:**

1. Document still **Processing** — wait for the **Ready** badge (polls automatically).
2. Wording gap: pure vector search dilutes exact codes/IDs. The system now runs hybrid dense+BM25 with RRF re-rank plus an exact-term bypass, but it needs the term verbatim — retry with the code/ID copied exactly.
3. Scanned/image-only PDF with no extractable text — VYAS can't see it. Re-upload a text-based export.
4. Old vectors: files ingested before the 600/120 table-aware chunking upgrade still use stale chunks. Re-upload the file (delete → upload again).

**Diagnose:** backend logs print per-query `top_score`, `lexical`, and `retrieval_time`:
```bash
docker compose logs backend | grep "chat retrieval" | tail -5
```
Low `top_score` + `lexical=False` on a question whose answer exists = retrieval gap (rephrase/re-ingest). High score but refusal text = generation-side issue.

## 4. Storage still shows MBs after deleting all documents

**Cause:** the Storage card historically measured the raw Chroma directory (`chroma.sqlite3` + WAL + `bm25.pkl`). SQLite never shrinks its files on delete — freed pages linger — so physical size stays in the MBs with zero documents. It's dead file space, not your data (`chunks` count does go to 0).

**Fix:** nothing is lost; to reclaim disk, wipe and re-ingest:
```bash
docker compose exec backend python -c "from app.services.vector_store import VectorStore; VectorStore().reset()"
```
(Deletes all vectors. Re-upload afterwards.)

## 5. Document stuck in "Processing" or marked "Failed"

**Fix:**

```bash
docker compose logs backend | grep -iE "error processing|quarantin|BM25 mirror" | tail -10
```

- Format/size gate: only PDF/DOCX/TXT/MD, ≤50MB.
- **Quarantined** (`"Document quarantined: no trustworthy content found"`): every chunk tripped the indirect-injection scan. Review the file for embedded instructions/macros before re-uploading.
- `BM25 mirror failed`: sparse index write error — dense vectors are still fine; restart backend to rebuild BM25 from Chroma automatically.

## 6. Slow replies

Isolate the stage first — every chat logs its split:
```bash
docker compose logs backend | grep -E "retrieval_time|llm_time" | tail -5
```

- `llm_time` high (>10s): you're on CPU Docker Ollama instead of native Metal. Use native Ollama (`OLLAMA_BASE_URL=http://host.docker.internal:11434`, models pulled locally) — 3–5x faster on Apple Silicon.
- `retrieval_time` high: reduce `top_k` or `RETRIEVAL_K`, or shrink `MAX_CONTEXT_LENGTH`.
- First-ever query slow, rest fast: cold model load; `OLLAMA_KEEP_ALIVE=30m` keeps it warm.

## 7. Dashboard empty / Judge stuck on "pending…"

- Empty tables with a working chat: `volumes/logs/metrics.jsonl` may have been reset — expected after **Reset dashboard**.
- `pending…` forever: the async judge needs the local LLM. Ollama down → proxy scores only (grounded score still shows; judge columns stay pending). Fix Ollama (see §2).
- `Dashboard API unreachable` banner: backend down — see §2.

## 8. Votes don't change answers

Expected behavior, not a bug: votes are a quality record (dashboard + future regression tests), not a live ranking signal. See USER_GUIDE "Voting on answers".

## 9. Tests fail

```bash
# Correct way (pinned deps live in the image):
docker exec rag-backend python -m pytest app/tests/ -v
```

- Never rely on system/Anaconda Python: its newer `langchain` skew breaks imports (`LangSmithParams` error). Use the container.
- `test_main.py` import errors after editing: run a syntax check first —
  `python3 -c "import ast; ast.parse(open('backend/app/main.py').read())"`.
- Frontend build fails on `TS6133` (unused import): remove it, then verify locally with `npx tsc -b` before `docker compose build frontend`.

## 10. Reset procedures

```bash
# Metrics only (dashboard empty, documents untouched) — or use the UI button:
curl -s -X POST http://localhost:8000/metrics/reset
# Vectors only (documents list + uploads untouched):
docker compose exec backend python -c "from app.services.vector_store import VectorStore; VectorStore().reset()"
# Everything (vectors + uploads + logs + metrics):
docker compose down -v
```

Uploads live in `volumes/documents/`, vectors in `volumes/chroma_db/`, metrics in `volumes/logs/metrics.jsonl`, app logs in `volumes/logs/app.log`.

## 11. Ports reference

| Service | URL |
|---|---|
| Chat (VYAS) | http://localhost:3000 |
| Dashboard | http://localhost:3000/dashboard |
| API + Swagger | http://localhost:8000 / http://localhost:8000/docs |
| Metrics API | http://localhost:8000/metrics/overview · `/metrics/requests` · `/metrics/timeseries` · `/guardrails/events` |
| Native Ollama | http://localhost:11434 |
