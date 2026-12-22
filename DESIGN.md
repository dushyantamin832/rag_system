# DESIGN.md

VYAS "Workspace" system: a calm admin workspace in white and near-black, with a grey band for the headline numbers. Tokens live in `frontend/src/styles/index.css`; Tailwind maps them in `frontend/tailwind.config.js`.

## Colour
| Role | Light | Dark |
|---|---|---|
| Paper (`background`, `card`) | `0 0% 100%` | `240 6% 7%` / `240 5% 10%` |
| Ink (`foreground`) and primary buttons (`primary`) | `240 6% 10%` | `60 9% 94%` (buttons invert) |
| Band (`band`: dashboard headline, chat welcome) | `240 5% 95%` | `240 5% 12%` |
| Active fill (`tint`) / hover fill (`accent`) | `240 5% 93%` / `240 5% 96%` | `240 4% 16%` / `240 4% 15%` |
| Rules (`border`) | `240 6% 90%` | `240 4% 18%` |
| Muted text | `240 4% 42%` | `240 5% 65%` |
| `good` | `152 60% 30%` | `152 50% 52%` |
| `bad` | `0 72% 45%` | `0 75% 66%` |

Colour is almost absent: ink does the work. `good` appears only on the grounded pill at 70% or more (weaker answers get a grey pill with a hatch swatch) and the "local models" dot; `bad` only for blocks and failures, always with words. `band`, `tint`, `good` and `bad` take Tailwind opacity modifiers (`bg-good/10`).

## Type
Geist (variable) for everything, Geist Mono for passage numbers and code, both self-hosted. Dashboard and sidebar headings, figures and card titles are medium (500), body 15–16px. Numbers are `tabular-nums`.

## Layout
- Three columns at `lg`+: sidebar 15% (min 13.5rem; collapses to a 4.5rem icon rail), work area 70%, right rail 15%.
- Sidebar: VYAS and collapse button, Chat/Dashboard with a sliding highlight, a compact, labelled dashed **Upload document** drop zone (black upload button when collapsed), the document list (file icon, name, passage count underneath), "Local models only" and the theme switch.
- Chat: header with the chat's name and **New chat**, a band welcome (document facts, or a large upload zone when the library is empty), answers in bordered cards, a rounded composer with a black Send. Right rail: chat history, named after each chat's first question, with rename and delete (Undo in a toast) on hover; saved in localStorage.
- Dashboard: band with toolbar (search, Refresh, Filters toggle, Reset), hourly bars (hatched when under 70% grounded), tick gauge, two clickable stats with arrows; when no requests came in, the bars give way to a short note; a metric strip of numbers only (reply times in seconds); a four-column request board (Needs review, Supported, Not supported, Blocked); answers under 70% grounded carry the same hatching as weak hours. Reset is a quiet button. Right rail: filters and the guardrail feed; it slides closed with **Filters**.
- Scrolling lists fade at their end (`.fade-end`). Weak scores use the `.hatch-chip` swatch. Guardrail categories show in plain words (`reason()`).
- Below `lg`: top bar with a menu sheet; board columns stack; filters sit above the board.

## Motion
Every control presses (`active:scale-[0.96]`, the `.press` utility and the Button base). Specific moments:
- Sidebar and right rail open and close by animating `grid-template-columns` (300ms).
- Nav highlight slides between pages; theme icon spins on toggle; the upload icon lifts on hover and on drag-over.
- Lists enter with a short stagger (`.enter`, set `--i`); cards change surface on hover; the last opened card turns black.
- Bars grow from the baseline, gauge ticks light up in order. Nothing loops except loaders.
- Refresh spins while loading; column arrows scroll to a column and pulse its outline; the sort arrow flips.
- Searching: `WaveLoader`. Loading data: `.shimmer`. First load per tab: `BookIntro`.
All of it stops under `prefers-reduced-motion`.

## Rules
- Sources belong to a whole answer and are reviewed on the dashboard, not in chat.
- Write Tailwind class names out in full; Tailwind drops class names built at runtime.
