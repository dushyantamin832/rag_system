import { AlertTriangle, ArrowUpDown } from 'lucide-react'
import { forwardRef, useState, type CSSProperties } from 'react'
import { secs, WEAK, type ReqRow } from './types'

export type ColumnKey = 'review' | 'up' | 'down' | 'blocked'

export const COLUMNS: { key: ColumnKey; title: string; empty: string; test: (r: ReqRow) => boolean }[] = [
  { key: 'review', title: 'Needs review', empty: 'Nothing waiting. Every answer has a vote.', test: (r) => r.guardrail_action !== 'block' && !r.feedback },
  { key: 'up', title: 'Supported', empty: 'Answers you mark as supported land here', test: (r) => r.guardrail_action !== 'block' && r.feedback === 'up' },
  { key: 'down', title: 'Not supported', empty: 'Answers you mark as not supported land here', test: (r) => r.guardrail_action !== 'block' && r.feedback === 'down' },
  { key: 'blocked', title: 'Blocked', empty: 'No questions have been blocked', test: (r) => r.guardrail_action === 'block' },
]

const day = (ts: string) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' })

function Card({ row, selected, index, onOpen }: { row: ReqRow; selected: boolean; index: number; onOpen: () => void }) {
  const blocked = row.guardrail_action === 'block'
  return (
    <li className="enter" style={{ '--i': index } as CSSProperties}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open answer and passages for: ${row.query}`}
        className={`press block w-full rounded-xl border p-4 text-left ${
          selected ? 'border-foreground bg-foreground text-background' : 'bg-card hover:bg-accent'
        }`}
      >
        <p className="line-clamp-2 break-words font-medium leading-snug">{row.query}</p>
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
          <span>{day(row.ts)}</span>
          {row.accuracy_pct != null && (
            <span className="flex items-center gap-1.5">
              · {row.accuracy_pct.toFixed(0)}% grounded
              {row.accuracy_pct < WEAK && (
                <span className="hatch inline-block h-2.5 w-4 rounded-sm border border-foreground/50 bg-background" title={`Below ${WEAK}%`} aria-hidden />
              )}
            </span>
          )}
          {row.latency_ms != null && (
            <span className="ml-auto" title="Reply time">
              {secs(row.latency_ms)}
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
        <h3 className="text-lg font-medium">{title}</h3>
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
