import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../../components/ui/button'
import { getJson, postJson } from '../../lib/api'
import Charts from './Charts'
import KpiGrid from './KpiGrid'
import RequestTable from './RequestTable'
import type { Bucket, GuardEvent, Overview, ReqRow } from './types'

export default function DashboardPage() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [rows, setRows] = useState<ReqRow[]>([])
  const [series, setSeries] = useState<Bucket[]>([])
  const [events, setEvents] = useState<GuardEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)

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

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-reader">
      <div className="mx-auto max-w-7xl space-y-6 px-5 py-6 md:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">Dashboard</h1>
          <Button variant="outline" onClick={resetDashboard} disabled={resetting}>
            {resetting ? 'Clearing…' : 'Reset dashboard'}
          </Button>
        </div>

        {error && (
          <p className="font-bold text-bad" role="alert">
            {error}
          </p>
        )}

        <section className="max-w-[75ch]" aria-label="How to read this page">
          <h2 className="mb-2 text-xl font-bold">How to read this page</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Grounded %</strong> is how closely an answer matches the passages retrieved from your documents. A high score is not proof the answer is correct, so check the source.</li>
            <li><strong>Blocked</strong> questions were stopped by safety checks (personal info, trick instructions, off-topic). The reason is always shown.</li>
            <li><strong>Votes</strong> tell us if an answer was good. Poor answers become test cases so future updates don’t repeat the mistake. You can undo your vote.</li>
          </ul>
        </section>

        <KpiGrid overview={overview} eventCount={events.length} />
        <Charts series={series} events={events} />
        <RequestTable rows={rows} onVote={vote} />
      </div>
    </main>
  )
}
