import type { ReqRow } from './types'

export interface Filters {
  search: string
  status: string
  category: string
  minAcc: number
  feedback: string
}

export const NO_FILTERS: Filters = { search: '', status: 'all', category: 'all', minAcc: 0, feedback: 'all' }

export function applyFilters(rows: ReqRow[], f: Filters) {
  const q = f.search.trim().toLowerCase()
  return rows.filter(
    (r) =>
      (!q || r.query.toLowerCase().includes(q) || r.answer.toLowerCase().includes(q)) &&
      (f.status === 'all' || (r.guardrail_action === 'block') === (f.status === 'blocked')) &&
      (f.category === 'all' || r.guardrail_category === f.category) &&
      (!f.minAcc || (r.accuracy_pct != null && r.accuracy_pct >= f.minAcc)) &&
      (f.feedback === 'all' || (f.feedback === 'none' ? !r.feedback : r.feedback === f.feedback)),
  )
}

const field = 'w-full min-w-0 rounded-md border bg-background px-2.5 py-1.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20'
const label = 'flex flex-col gap-1 text-xs font-medium text-muted-foreground'

interface Props {
  value: Filters
  onChange: (f: Filters) => void
  categories: string[]
  shown: number
  total: number
  className?: string
}

/** Narrow the request log. Lives in the right rail on wide screens, above the table on narrow ones. */
export default function RequestFilters({ value, onChange, categories, shown, total, className = '' }: Props) {
  const set = <K extends keyof Filters>(key: K, v: Filters[K]) => onChange({ ...value, [key]: v })
  const active = JSON.stringify(value) !== JSON.stringify(NO_FILTERS)
  return (
    <section className={`space-y-3 ${className}`} aria-label="Filter requests">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Filters</h2>
        {active && (
          <button type="button" onClick={() => onChange(NO_FILTERS)} className="text-xs font-medium text-primary hover:underline">
            Reset
          </button>
        )}
      </div>
      <label className={label}>
        Search
        <input value={value.search} onChange={(e) => set('search', e.target.value)} placeholder="Question or answer…" className={field} />
      </label>
      <label className={label}>
        Safety
        <select value={value.status} onChange={(e) => set('status', e.target.value)} className={field}>
          <option value="all">All</option>
          <option value="allowed">Allowed</option>
          <option value="blocked">Blocked</option>
        </select>
      </label>
      <label className={label}>
        Block reason
        <select value={value.category} onChange={(e) => set('category', e.target.value)} className={field}>
          <option value="all">All</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className={label}>
        <span className="flex justify-between">
          Min grounded <span className="tabular-nums text-foreground">{value.minAcc}%</span>
        </span>
        <input type="range" min={0} max={100} step={5} value={value.minAcc} onChange={(e) => set('minAcc', Number(e.target.value))} className="w-full accent-primary" />
      </label>
      <label className={label}>
        Vote
        <select value={value.feedback} onChange={(e) => set('feedback', e.target.value)} className={field}>
          <option value="all">All</option>
          <option value="up">Voted good</option>
          <option value="down">Voted poor</option>
          <option value="none">Not voted</option>
        </select>
      </label>
      <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {shown} of {total} requests shown
      </p>
    </section>
  )
}
