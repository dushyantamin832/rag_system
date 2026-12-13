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

- **THESIS:** The quoted passage is as large as the answer. Refuses the default of sources hidden in chips under a chat bubble.
- **OWN-WORLD:** White paper, near-black ink, highlighter inks (yellow, mint, pink, blue, orange) that identify each passage; Atkinson Hyperlegible, Source Code Pro for code only; 3px ink rule under the header.
- **STORY:** Ask, read the answer, see the same colours on the excerpts, judge for yourself, vote.
- **FIRST VIEWPORT:** Header with Chat/Dashboard tabs and Documents; conversation left (5/12) with composer pinned at its foot; passage reader right (7/12).
- **FORM:** Highlighter study copy, grounded candidate 1, chosen by the user over the rolled candidate. seed:ec90b99a0892568b
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
