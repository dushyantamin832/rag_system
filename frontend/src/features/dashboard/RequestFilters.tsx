import { ChevronDown } from 'lucide-react'
import { reason, type ReqRow } from './types'

export interface Filters {
  search: string
  category: string
  minAcc: number
}

export const NO_FILTERS: Filters = { search: '', category: 'all', minAcc: 0 }

export function applyFilters(rows: ReqRow[], f: Filters) {
  const q = f.search.trim().toLowerCase()
  return rows.filter(
    (r) =>
      (!q || r.query.toLowerCase().includes(q) || r.answer.toLowerCase().includes(q)) &&
      (f.category === 'all' || r.guardrail_category === f.category) &&
      (!f.minAcc || (r.accuracy_pct != null && r.accuracy_pct >= f.minAcc)),
  )
}

const field = 'w-full min-w-0 rounded-lg border bg-background px-2.5 py-2 text-sm transition-colors hover:border-foreground/40 focus:border-foreground focus:outline-none'
const label = 'flex flex-col gap-1.5 text-xs font-medium text-muted-foreground'

interface Props {
  value: Filters
  onChange: (f: Filters) => void
  categories: string[]
  shown: number
  total: number
  className?: string
}

/** Narrow the request board. Search lives in the toolbar; these live in the right rail. */
export default function RequestFilters({ value, onChange, categories, shown, total, className = '' }: Props) {
  const set = <K extends keyof Filters>(key: K, v: Filters[K]) => onChange({ ...value, [key]: v })
  const active = value.category !== 'all' || value.minAcc > 0 || value.search !== ''
  return (
    <section className={`space-y-4 ${className}`} aria-label="Filter requests">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-medium">Filters</h2>
        {active && (
          <button type="button" onClick={() => onChange(NO_FILTERS)} className="press animate-in fade-in text-xs font-medium underline-offset-4 hover:underline">
            Clear all
          </button>
        )}
      </div>
      <label className={label}>
        Block reason
        <span className="relative">
          <select value={value.category} onChange={(e) => set('category', e.target.value)} className={`${field} appearance-none pr-8 text-foreground`}>
            <option value="all">All</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {reason(c)}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2" aria-hidden />
        </span>
      </label>
      <label className={label}>
        <span className="flex justify-between">
          Min grounded <span className="tabular-nums text-foreground">{value.minAcc}%</span>
        </span>
        <input type="range" min={0} max={100} step={5} value={value.minAcc} onChange={(e) => set('minAcc', Number(e.target.value))} className="w-full cursor-pointer accent-foreground" />
      </label>
      <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {shown} of {total} requests shown
      </p>
    </section>
  )
}
