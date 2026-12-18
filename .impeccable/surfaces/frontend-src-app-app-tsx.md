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

- **THESIS:** An admin workspace where ink does the work: white paper, near-black type and buttons, one cream band for the numbers that matter. Refuses dashboards that shout with colour.
- **OWN-WORLD:** Geist; near-black primary; cream band; hatched bars for weak hours; tick gauge; bordered request cards in four review columns with the selected card inverted; press feedback on every control.
- **STORY:** Ask in chat, vote; on the dashboard see the band, jump to Needs review, open a card, check passages, mark it, watch it move.
- **FIRST VIEWPORT:** Collapsible 15% sidebar, 70% work area, 15% right rail (empty on chat; filters and guardrail feed on the dashboard).
- **FORM:** Restyle led by a user-supplied CRM screenshot (kept local, not committed); layout and the book intro carried over from the Annual report build.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
