# TASK.md

VYAS revamp. Tick a box when the work is verified. Bugs are tracked in [BUG.md](BUG.md).

- [x] **Phase 0: Tracking**: `TASK.md`, `BUG.md`
- [x] **Phase 1: Layout**: flatten `rag-system/` to root, docs into `docs/`, delete dead `app/` and `test_enev` (doc paths are rewritten in Phase 5)
- [x] **Phase 2: Backend structure**: `core/`, `api/`, `schemas/`; same API paths and response shapes
- [x] **Phase 3: Performance and bugs**: threadpool for blocking calls, cached listings, fix B-01…B-07, B-10…B-15, B-17
- [x] **Phase 4: UI revamp**: pick a direction from mockups, feature folders, fix B-08, B-09
- [x] **Phase 5: Docs**: README, `docs/`, `AGENTS.md`, `DESIGN.md`
- [x] **Phase 6: Admin review**: passages moved from chat to a per-request dashboard popup; draft kept across tabs
- [x] **Phase 7: UI revamp (Annual report)**: 15/70/15 layout with navigation and documents in the left sidebar, Geist and one deep green, wave loader, shimmer placeholders, book-opening intro, dashboard filters and guardrail feed in the right rail
- [x] **Phase 8: Workspace UI**: reference-led restyle (cream band, black buttons, request board), collapsible sidebar and filters rail, micro-interactions on every control, New chat
- [x] **Phase 9: Chat history and upload**: saved chats in the right rail (named by first question, rename, delete with Undo), labelled upload drop zone in the sidebar and on the empty chat page
- [x] **Phase 10: Guardrail hardening**: identity answer, output guard (self-description, prompt leak, secrets) on both routes, disguise-resistant input checks, fenced untrusted excerpts, fixed small talk, per-client rate limit, request limits (B-24 to B-31)
