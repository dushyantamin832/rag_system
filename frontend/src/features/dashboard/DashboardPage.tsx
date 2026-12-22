import { ChevronDown, PanelRightClose, PanelRightOpen, RotateCw, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { toast } from 'sonner'
import { Button } from '../../components/ui/button'
import { getJson, postJson } from '../../lib/api'
import GuardrailFeed from './GuardrailFeed'
import MetricStrip from './MetricStrip'
import { Column, COLUMNS, type ColumnKey } from './RequestBoard'
import RequestDialog from './RequestDialog'
import RequestFilters, { applyFilters, NO_FILTERS, type Filters } from './RequestFilters'
import StatsBand from './StatsBand'
import type { Bucket, GuardEvent, Overview, ReqRow } from './types'

export default function DashboardPage() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [rows, setRows] = useState<ReqRow[]>([])
  const [series, setSeries] = useState<Bucket[]>([])
  const [events, setEvents] = useState<GuardEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [railOpen, setRailOpen] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [flash, setFlash] = useState<ColumnKey | null>(null)
  const columnRefs = useRef<Partial<Record<ColumnKey, HTMLElement | null>>>({})

  const load = useCallback(async () => {
    try {
      const [o, r, t, e] = await Promise.all([
        getJson<Overview>('/metrics/overview'),
        getJson<ReqRow[]>('/metrics/requests?limit=200'),
        getJson<Bucket[]>('/metrics/timeseries?bucket=hour&limit=48'),
        getJson<GuardEvent[]>('/guardrails/events?limit=50'),
      ])
      setOverview(o)
      setRows(r)
      setSeries(t)
      setEvents(e)
      setError(null)
    } catch {
      setError('Dashboard API unreachable. Check that the backend is running.')
    }
  }, [])

  useEffect(() => {
    load()
    const id = window.setInterval(load, 15000)
    return () => window.clearInterval(id)
  }, [load])

  const refresh = async () => {
    setRefreshing(true)
    // Keep the spin visible long enough to read as feedback.
    await Promise.all([load(), new Promise((r) => setTimeout(r, 600))])
    setRefreshing(false)
  }

  const vote = async (request_id: string, value: 'up' | 'down' | 'clear') => {
    const res = await postJson('/metrics/feedback', { request_id, vote: value }).catch(() => null)
    if (!res?.ok) toast.error('Could not save your vote. Try again.')
    load()
  }

  const resetDashboard = async () => {
    if (!window.confirm('Clear all dashboard data (requests, votes, scores)? Documents are untouched.')) return
    setResetting(true)
    try {
      await postJson('/metrics/reset', {})
      await load()
    } finally {
      setResetting(false)
    }
  }

  const show = (key: ColumnKey) => {
    columnRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setFlash(null)
    requestAnimationFrame(() => setFlash(key))
  }

  const open = (id: string) => {
    setOpenId(id)
    setSelectedId(id)
  }

  const filtered = applyFilters(rows, filters)
  const categories = [...new Set(rows.map((r) => r.guardrail_category).filter((c): c is string => !!c))]
  const filterProps = { value: filters, onChange: setFilters, categories, shown: filtered.length, total: rows.length }
  const needsReview = rows.filter(COLUMNS[0].test).length

  return (
    <main
      className="grid min-h-0 grid-cols-[minmax(0,1fr)] overflow-y-auto transition-[grid-template-columns] duration-300 ease-[cubic-bezier(.3,.7,.2,1)] lg:grid-cols-[minmax(0,1fr)_var(--rail)] lg:overflow-hidden"
      style={{ '--rail': railOpen ? 'calc(15 / 85 * 100%)' : '0px' } as CSSProperties}
    >
      <div className="min-w-0 lg:overflow-y-auto">
        <div className="bg-band px-6 pb-8 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-[7rem] sm:min-w-[12rem] flex-1 items-center gap-2 rounded-xl px-1 text-muted-foreground transition-colors focus-within:text-foreground">
              <Search className="size-4 shrink-0" aria-hidden />
              <span className="sr-only">Search requests</span>
              <input
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                placeholder="Search"
                className="min-w-0 flex-1 bg-transparent py-2 text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </label>
            <Button variant="ghost" onClick={refresh} disabled={refreshing} className="h-10 hover:bg-background/60">
              <RotateCw className={refreshing ? 'animate-[spin-once_.6s_cubic-bezier(.3,.7,.2,1)_infinite]' : ''} /> <span className="sr-only sm:not-sr-only">Refresh</span>
            </Button>
            <Button variant="ghost" onClick={() => setRailOpen(!railOpen)} className="hidden h-10 hover:bg-background/60 lg:inline-flex" aria-expanded={railOpen}>
              {railOpen ? <PanelRightClose /> : <PanelRightOpen />} Filters
            </Button>
            <Button variant="ghost" onClick={resetDashboard} disabled={resetting} className="h-10 text-muted-foreground hover:bg-background/60">
              {resetting ? 'Clearing…' : 'Reset dashboard'}
            </Button>
          </div>

          <h1 className="mb-6 mt-6 text-3xl font-medium tracking-tight">Dashboard</h1>
          {error && (
            <p className="mb-6 animate-in fade-in rounded-xl bg-bad/10 px-4 py-3 text-sm font-medium text-bad" role="alert">
              {error}
            </p>
          )}
          <StatsBand overview={overview} series={series} needsReview={needsReview} onShow={show} />
        </div>

        <div className="space-y-10 px-6 py-8">
          <MetricStrip overview={overview} />
          <RequestFilters {...filterProps} className="lg:hidden" />

          <section aria-label="Requests">
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
              {COLUMNS.map((c) => (
                <Column
                  key={c.key}
                  ref={(el) => {
                    columnRefs.current[c.key] = el
                  }}
                  title={c.title}
                  empty={c.empty}
                  rows={filtered.filter(c.test)}
                  selectedId={selectedId}
                  flash={flash === c.key}
                  onOpen={open}
                />
              ))}
            </div>
          </section>

          <details className="group max-w-[75ch] rounded-2xl border px-5 py-4 text-sm text-muted-foreground">
            <summary className="press flex cursor-pointer list-none items-center justify-between font-medium text-foreground [&::-webkit-details-marker]:hidden">
              How to read this page
              <ChevronDown className="size-4 transition-transform duration-300 group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 animate-in fade-in slide-in-from-top-1">
              <li><strong className="font-medium text-foreground">Grounded %</strong> is how closely an answer matches the passages retrieved from your documents. A high score is not proof the answer is correct, so open the card and check the passages.</li>
              <li><strong className="font-medium text-foreground">Needs review</strong> holds answers nobody has voted on yet. Mark each one supported or not supported and it moves to that column.</li>
              <li><strong className="font-medium text-foreground">Blocked</strong> questions were stopped by safety checks (personal info, trick instructions, off-topic). The reason is always shown.</li>
              <li><strong className="font-medium text-foreground">Hatching</strong> marks answers, and hours averaging, under 70% grounded.</li>
            </ul>
          </details>
        </div>
      </div>

      <aside
        className={`min-w-0 overflow-hidden border-t lg:border-l lg:border-t-0 ${railOpen ? '' : 'lg:border-l-0'}`}
        aria-label="Filters and guardrail feed"
      >
        <div className={`space-y-8 px-6 py-8 transition-opacity duration-200 lg:h-full lg:overflow-y-auto lg:px-4 lg:py-6 ${railOpen ? 'opacity-100' : 'lg:opacity-0'}`}>
          <RequestFilters {...filterProps} className="hidden lg:block" />
          <GuardrailFeed events={events} />
        </div>
      </aside>

      <RequestDialog row={rows.find((r) => r.id === openId)} onClose={() => setOpenId(null)} onVote={vote} />
    </main>
  )
}
