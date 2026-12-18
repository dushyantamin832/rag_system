import { AlertTriangle, ArrowUpDown, CalendarDays, Gauge, Timer } from 'lucide-react'
import { forwardRef, useState, type CSSProperties } from 'react'
import type { ReqRow } from './types'

export type ColumnKey = 'review' | 'up' | 'down' | 'blocked'

export const COLUMNS: { key: ColumnKey; title: string; empty: string; test: (r: ReqRow) => boolean }[] = [
  { key: 'review', title: 'Needs review', empty: 'Nothing waiting. Every answer has a vote.', test: (r) => r.guardrail_action !== 'block' && !r.feedback },
  { key: 'up', title: 'Supported', empty: 'Answers you mark as supported land here.', test: (r) => r.guardrail_action !== 'block' && r.feedback === 'up' },
  { key: 'down', title: 'Not supported', empty: 'Answers you mark as not supported land here.', test: (r) => r.guardrail_action !== 'block' && r.feedback === 'down' },
  { key: 'blocked', title: 'Blocked', empty: 'No questions have been blocked.', test: (r) => r.guardrail_action === 'block' },
]

const day = (ts: string) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' })

function Card({ row, selected, index, onOpen }: { row: ReqRow; selected: boolean; index: number; onOpen: () => void }) {
  const chip = `flex items-center gap-1 rounded-md border px-1.5 py-0.5 ${selected ? 'border-background/25' : ''}`
  const blocked = row.guardrail_action === 'block'
  return (
    <li className="enter" style={{ '--i': index } as CSSProperties}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open answer and passages for: ${row.query}`}
        className={`press block w-full rounded-xl border p-4 text-left hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgb(0_0_0/0.08)] ${
          selected ? 'border-foreground bg-foreground text-background' : 'bg-card'
        }`}
      >
        <p className="line-clamp-2 break-words font-semibold leading-snug">{row.query}</p>
        <p className={`mt-1.5 line-clamp-2 break-words text-sm ${selected ? 'text-background/70' : 'text-muted-foreground'}`}>
          {blocked ? (
            <span className={`inline-flex items-center gap-1 ${selected ? '' : 'text-bad'}`}>
              <AlertTriangle className="size-3.5" aria-hidden /> Blocked: {row.guardrail_category}
            </span>
          ) : (
            row.answer
          )}
        </p>
        <div className={`mt-3 flex flex-wrap items-center gap-1.5 text-xs tabular-nums ${selected ? 'text-background/80' : 'text-muted-foreground'}`}>
          <span className={chip}>
            <CalendarDays className="size-3.5" aria-hidden /> {day(row.ts)}
          </span>
          {row.accuracy_pct != null && (
            <span className={chip} title="Grounded">
              <Gauge className="size-3.5" aria-hidden /> {row.accuracy_pct.toFixed(0)}%
            </span>
          )}
          {row.latency_ms != null && (
            <span className="ml-auto flex items-center gap-1" title="Reply time">
              <Timer className="size-3.5" aria-hidden /> {(row.latency_ms / 1000).toFixed(1)}s
            </span>
          )}
        </div>
      </button>
    </li>
  )
}

interface ColumnProps {
  title: string
  empty: string
  rows: ReqRow[]
  selectedId: string | null
  flash: boolean
  onOpen: (id: string) => void
}

export const Column = forwardRef<HTMLElement, ColumnProps>(function Column({ title, empty, rows, selectedId, flash, onOpen }, ref) {
  const [oldestFirst, setOldestFirst] = useState(false)
  const sorted = oldestFirst ? [...rows].reverse() : rows
  return (
    <section ref={ref} className={`min-w-0 scroll-mt-6 rounded-2xl ${flash ? 'animate-[ring-pulse_.9s_ease-out_2]' : ''}`} aria-label={title}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{title}</h3>
        <button
          type="button"
          onClick={() => setOldestFirst(!oldestFirst)}
          className="press flex items-center gap-1.5 rounded-lg border px-2 py-1 text-sm tabular-nums hover:bg-accent"
          aria-label={`${rows.length} requests, sorted ${oldestFirst ? 'oldest' : 'newest'} first. Reverse order`}
          title={oldestFirst ? 'Oldest first' : 'Newest first'}
        >
          {rows.length}
          <ArrowUpDown className={`size-3.5 transition-transform duration-300 ${oldestFirst ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </header>
      {sorted.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ol className="max-h-[44rem] space-y-3 overflow-y-auto p-0.5 pb-2">
          {sorted.map((r, i) => (
            <Card key={r.id} row={r} index={i} selected={r.id === selectedId} onOpen={() => onOpen(r.id)} />
          ))}
        </ol>
      )}
    </section>
  )
})
