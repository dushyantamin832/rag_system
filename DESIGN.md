# DESIGN.md

VYAS "Highlighter" system. Chat is one quiet column; checking an answer against its passages happens on the dashboard. Tokens live in `frontend/src/styles/index.css`.

## Colour
| Role | Light | Dark |
|---|---|---|
| Paper (`background`) | `60 33% 99%` | `60 4% 8%` |
| Ink (`foreground`, `primary`) | `60 4% 11%` | `60 16% 91%` |
| Reader pane (`reader`) | `60 19% 95%` | `60 5% 6%` |
| Muted text | `60 4% 32%` | `60 6% 68%` |

`good` and `bad` are for status only, always with an icon or words.

**Inks** identify the passages of one answer, in order: yellow `#ffe45c`, mint `#b6f0c8`, pink `#ffc4d6`, blue `#bfe0ff`, orange `#ffd3a3`. Text on ink is always `#1d1d1b`, in both themes. Use them for nothing else except the VYAS wordmark and text selection.

## Type
Atkinson Hyperlegible 400/700 for everything; Source Code Pro only for code. Both self-hosted. Passages are `text-lg leading-loose`; answer measure is at most 68ch.

## Layout
- Header with a 3px ink rule: wordmark, Chat/Dashboard tabs, Documents, theme.
- Chat: one centred column (max `3xl`) with the composer pinned.
- Dashboard: how to read, KPI grid, two charts, request table. View opens a scrolling dialog: answer, then passages, with fixed title and Yes/No vote.

## Components
shadcn/ui primitives. Flat: 1px borders (2px on passage cards), no shadows, gradients or decorative motion. Icons are lucide.

## Rules
- Sources belong to a whole answer. Never link a single sentence to a passage.
- Ink class names are written out in full (`lib/format.ts`), or Tailwind drops them.
- Refusal copy is locked (see `AGENTS.md`).
