---
version: 1
slug: "frontend-src-app-app-tsx"
primary_target: "frontend/src/app/App.tsx"
related_targets: []
---

# VYAS chat + dashboard

Mode: Operate. Audience: staff and developers checking company documents. Job: ask, then verify the answer against the source.
Constraints: dashboard keeps its layout structure; API and SSE contract unchanged; sources are per answer, never per sentence.

## Direction contract

- **THESIS:** A document tool should read like a well-set annual report: ruled, numbered, quiet, with one colour that means "trust". Refuses the default of a chat app dressed in brand gradients.
- **OWN-WORLD:** White stock, graphite ink, one deep green (#0f6e56); Geist and Geist Mono; hairline rules instead of cards; numbered document list; wave-form search loader; shimmer placeholders; a book-cover intro that opens at the spine.
- **STORY:** Open the book, pick a document in the margin, ask, watch the wave while VYAS searches, read the answer and its grounded score; an admin checks the passages on the dashboard.
- **FIRST VIEWPORT:** Left 15% sidebar (wordmark, Chat/Dashboard, documents), centre 70% conversation with composer pinned, right 15% empty on chat and filters plus guardrail feed on the dashboard.
- **FORM:** "Annual report" study, chosen by the user from three sketches (assigned, model pick, canon) in .impeccable/mocks/decision; model pick. seed:afef53657a3411bb
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
