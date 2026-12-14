# DESIGN.md

VYAS "Annual report" system: white stock, graphite ink, one deep green. Calm, ruled and numbered, like a well-set company report. Tokens live in `frontend/src/styles/index.css`; Tailwind maps them in `frontend/tailwind.config.js`.

## Colour
| Role | Light | Dark |
|---|---|---|
| Stock (`background`) | `0 0% 100%` | `216 12% 8%` |
| Ink (`foreground`) | `213 13% 14%` (graphite `#1f2328`) | `210 14% 92%` |
| Green (`primary`, `ring`, `good`) | `165 76% 24%` (`#0f6e56`) | `160 56% 46%` |
| Tint (`tint`: active nav, grounded pill, selection) | `160 40% 94%` | `162 30% 15%` |
| Sidebar (`reader`) | `210 17% 98%` | `216 12% 7%` |
| Rules (`border`) | `210 14% 89%` | `216 9% 20%` |
| Muted text | `212 8% 40%` | `212 9% 64%` |

Green is the only accent: active navigation, the upload action, the grounded score, chart series, focus. `bad` is for failures and blocks only, always with words. The Send button is graphite, not green, so the composer reads as neutral.

## Type
Geist (variable, 100–900) for everything; Geist Mono for document numbers (`01`, `02`) and code. Both self-hosted. Page titles 30px semibold; questions 20px semibold; answers 16px / 1.7, measure at most 68ch. Numbers are `tabular-nums`. Small section labels in the sidebar are uppercase with tracking; nowhere else.

## Layout
- Three columns at `lg` and up: sidebar 15% (min 13rem), work area 70%, right rail 15%. At 1440px that is 216 / 1008 / 216.
- Sidebar: wordmark, Chat and Dashboard navigation, the document library (upload button, ruled numbered list, progress), then "Local models only" and the theme switch.
- Chat: conversation centred in the work area (max `3xl`), composer pinned at its foot. Right rail is deliberately empty.
- Dashboard: title and Reset, KPI strip (ruled, no cards), two charts, request table, "How to read this page". Right rail holds the request filters and the guardrail feed. View opens a scrolling dialog: answer, then numbered passages, fixed title and Yes/No vote.
- Below `lg`: a top bar with a menu button opens the sidebar as a sheet; dashboard filters move above the table and the feed goes under the page.

## Loading
- Searching: `WaveLoader`, 22 green bars in a travelling wave. Label "Searching your documents…", then "Writing the answer…" once passages are found.
- Data not yet loaded (document list, KPIs, request dialog): `.shimmer` placeholders shaped like the content.
- First load, once per tab: `BookIntro`. The cover (VYAS, "A Knowledge Navigator", a green rule) splits at the spine and both halves swing open in 3D. It never plays on page switches or for reduced-motion users.

## Components
shadcn/ui primitives. Flat: 1px rules, no shadows except a hairline on the composer, no gradients. Icons are lucide. Motion is limited to the intro, the wave, shimmer and a short rise-in for new answers; all of it stops under `prefers-reduced-motion`.

## Rules
- Sources belong to a whole answer and are reviewed on the dashboard, not in chat.
- Write Tailwind class names out in full; Tailwind drops class names built at runtime.
