import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../../components/ui/button'
import { getJson, postJson } from '../../lib/api'
import Charts from './Charts'
import GuardrailFeed from './GuardrailFeed'
import KpiGrid from './KpiGrid'
import RequestFilters, { applyFilters, NO_FILTERS, type Filters } from './RequestFilters'
import RequestTable from './RequestTable'
import type { Bucket, GuardEvent, Overview, ReqRow } from './types'

export default function DashboardPage() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [rows, setRows] = useState<ReqRow[]>([])
  const [series, setSeries] = useState<Bucket[]>([])
  const [events, setEvents] = useState<GuardEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)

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

  const filtered = applyFilters(rows, filters)
  const categories = [...new Set(rows.map((r) => r.guardrail_category).filter((c): c is string => !!c))]
  const filterProps = { value: filters, onChange: setFilters, categories, shown: filtered.length, total: rows.length }

  return (
    <main className="grid min-h-0 overflow-y-auto lg:grid-cols-[1fr_minmax(0,calc(15/85*100%))] lg:overflow-hidden">
      <div className="min-w-0 lg:overflow-y-auto">
        <div className="mx-auto max-w-6xl space-y-10 px-6 py-10">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-semibold">Dashboard</h1>
              <p className="mt-1 text-sm text-muted-foreground">Answer quality, safety and speed. Refreshes every 15 seconds.</p>
            </div>
            <Button variant="outline" onClick={resetDashboard} disabled={resetting}>
              {resetting ? 'Clearing…' : 'Reset dashboard'}
            </Button>
          </header>

          {error && (
            <p className="text-sm font-medium text-bad" role="alert">
              {error}
            </p>
          )}

          <KpiGrid overview={overview} eventCount={events.length} loading={!overview && !error} />
          <Charts series={series} events={events} />
          <RequestFilters {...filterProps} className="lg:hidden" />
          <RequestTable rows={filtered} total={rows.length} onVote={vote} />

          <section className="max-w-[75ch] border-t pt-6 text-sm text-muted-foreground" aria-label="How to read this page">
            <h2 className="mb-2 text-base font-semibold text-foreground">How to read this page</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li><strong className="font-medium text-foreground">Grounded %</strong> is how closely an answer matches the passages retrieved from your documents. A high score is not proof the answer is correct, so open the passages and check.</li>
              <li><strong className="font-medium text-foreground">Blocked</strong> questions were stopped by safety checks (personal info, trick instructions, off-topic). The reason is always shown.</li>
              <li><strong className="font-medium text-foreground">Votes</strong> tell us if an answer was good. Poor answers become test cases so future updates don’t repeat the mistake. You can undo your vote.</li>
            </ul>
          </section>
        </div>
      </div>
      <aside className="space-y-8 border-t px-6 py-8 lg:overflow-y-auto lg:border-l lg:border-t-0 lg:px-4 lg:py-10" aria-label="Filters and guardrail feed">
        <RequestFilters {...filterProps} className="hidden lg:block" />
        <GuardrailFeed events={events} />
      </aside>
    </main>
  )
}
