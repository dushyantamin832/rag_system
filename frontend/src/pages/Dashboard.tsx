import { AlertTriangle, Bot, CheckCircle, Info, Moon, ShieldAlert, Sun } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { API_URL } from '../App'
import { useTheme } from '../hooks/useTheme'
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip'

interface Overview {
  total_requests: number
  blocked_requests: number
  block_rate_pct: number
  avg_accuracy_pct: number | null
  avg_faithfulness_pct: number | null
  avg_relevancy_pct: number | null
  avg_precision_pct: number | null
  judged_requests: number
  latency_p50_ms: number
  latency_p95_ms: number
}

interface ReqRow {
  id: string
  ts: string
  session_id: string
  query: string
  answer: string
  sources_count: number
  guardrail_action: string | null
  guardrail_category: string | null
  faithfulness_pct: number | null
  relevancy_pct: number | null
  precision_pct: number | null
  accuracy_pct: number | null
  judge_faithfulness: number | null
  judge_relevancy: number | null
  latency_ms: number | null
  feedback: string | null
}

interface Bucket {
  ts: string
  requests: number
  avg_accuracy: number | null
  p50_latency: number | null
}

interface GuardEvent {
  id: string
  ts: string
  category: string | null
  query: string
  session_id: string
}

/** Hover ⓘ for non-technical explanations. Always pairs with visible helper text. */
function InfoTip({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`What does this mean? ${text}`}
          className="inline-flex items-center opacity-50 hover:opacity-100 align-middle ml-1"
        >
          <Info className="w-3.5 h-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-[260px] text-xs leading-relaxed">{text}</TooltipContent>
    </Tooltip>
  )
}

function Kpi({ label, value, sub, tip }: { label: string; value: string; sub?: string; tip: string }) {
  return (
    <div className="neu-raised p-4">
      <p className="text-xs font-semibold uppercase tracking-wide opacity-70">
        {label}
        <InfoTip text={tip} />
      </p>
      <p className="text-3xl font-extrabold mt-1">{value}</p>
      {sub && <p className="text-xs opacity-60 mt-1">{sub}</p>}
    </div>
  )
}

function SectionTitle({ children, helper, tip }: { children: React.ReactNode; helper: string; tip: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-bold text-lg">
        {children}
        <InfoTip text={tip} />
      </h2>
      <p className="text-xs opacity-60 mt-1">{helper}</p>
    </div>
  )
}

export default function Dashboard() {
  const { theme, setTheme } = useTheme()
  const [overview, setOverview] = useState<Overview | null>(null)
  const [rows, setRows] = useState<ReqRow[]>([])
  const [series, setSeries] = useState<Bucket[]>([])
  const [events, setEvents] = useState<GuardEvent[]>([])
  const [error, setError] = useState<string | null>(null)

  // Table filters
  const [fSearch, setFSearch] = useState('')
  const [fStatus, setFStatus] = useState<'all' | 'allowed' | 'blocked'>('all')
  const [fCategory, setFCat] = useState('all')
  const [fMinAcc, setFMinAcc] = useState(0)
  const [fFeedback, setFFeedback] = useState('all')

  const load = useCallback(async () => {
    try {
      const [o, r, t, e] = await Promise.all([
        fetch(`${API_URL}/metrics/overview`).then((x) => x.json()),
        fetch(`${API_URL}/metrics/requests?limit=200`).then((x) => x.json()),
        fetch(`${API_URL}/metrics/timeseries?bucket=hour&limit=48`).then((x) => x.json()),
        fetch(`${API_URL}/guardrails/events?limit=50`).then((x) => x.json()),
      ])
      setOverview(o)
      setRows(r)
      setSeries(t)
      setEvents(e)
      setError(null)
    } catch {
      setError('Dashboard API unreachable — is the backend running?')
    }
  }, [])

  useEffect(() => {
    load()
    const id = window.setInterval(load, 15000)
    return () => window.clearInterval(id)
  }, [load])

  const sendVote = async (request_id: string, vote: 'up' | 'down' | 'clear') => {
    await fetch(`${API_URL}/metrics/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id, vote }),
    })
    load()
  }

  const [resetting, setResetting] = useState(false)
  const resetDashboard = async () => {
    if (!window.confirm('Clear all dashboard data (requests, votes, scores)? Documents are untouched.')) return
    setResetting(true)
    try {
      await fetch(`${API_URL}/metrics/reset`, { method: 'POST' })
      await load()
    } finally {
      setResetting(false)
    }
  }

  const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(0)}%`)

  const categories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.guardrail_category).filter(Boolean))) as string[],
    [rows],
  )

  const filtered = useMemo(() => {
    const q = fSearch.trim().toLowerCase()
    return rows.filter((r) => {
      if (q && !(r.query.toLowerCase().includes(q) || r.answer.toLowerCase().includes(q))) return false
      if (fStatus === 'blocked' && r.guardrail_action !== 'block') return false
      if (fStatus === 'allowed' && r.guardrail_action === 'block') return false
      if (fCategory !== 'all' && r.guardrail_category !== fCategory) return false
      if (fMinAcc > 0 && (r.accuracy_pct == null || r.accuracy_pct < fMinAcc)) return false
      if (fFeedback === 'up' && r.feedback !== 'up') return false
      if (fFeedback === 'down' && r.feedback !== 'down') return false
      if (fFeedback === 'none' && r.feedback) return false
      return true
    })
  }, [rows, fSearch, fStatus, fCategory, fMinAcc, fFeedback])

  const resetFilters = () => {
    setFSearch('')
    setFStatus('all')
    setFCat('all')
    setFMinAcc(0)
    setFFeedback('all')
  }
  const filtersActive =
    fSearch !== '' || fStatus !== 'all' || fCategory !== 'all' || fMinAcc > 0 || fFeedback !== 'all'

  const blocksByCat: Record<string, number> = {}
  events.forEach((e) => {
    const c = e.category || 'unknown'
    blocksByCat[c] = (blocksByCat[c] || 0) + 1
  })
  const blockData = Object.entries(blocksByCat).map(([name, count]) => ({ name, count }))

  const inputCls = 'neu-input px-3 py-2 text-sm min-w-0'

  return (
    <div className="neu-root min-h-screen p-4 md:p-6">
      <div className="max-w-7xl mx-auto">
        <header className="neu-raised p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight flex items-center gap-3">
              <span className="neu-avatar w-12 h-12 rounded-2xl flex items-center justify-center bg-gradient-to-br from-indigo-500 to-violet-600">
                <Bot className="w-6 h-6 text-white" />
              </span>
              VYAS
            </h1>
            <p className="mt-2 text-sm md:text-base opacity-80 font-medium">
              A Knowledge Navigator
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={resetDashboard}
              disabled={resetting}
              className="neu-btn px-4 py-2.5 text-sm"
              title="Clear all dashboard data (requests, votes, scores). Your documents are not touched."
            >
              {resetting ? 'Clearing…' : 'Reset dashboard'}
            </button>            <button
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-pressed={theme === 'dark'}
              aria-label="Toggle dark mode"
              className="neu-btn px-4 py-2.5 flex items-center gap-2 text-sm"
              title="Switch between light and dark appearance"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              {theme === 'light' ? 'Dark mode' : 'Light mode'}
            </button>
            <Link to="/" className="neu-btn px-4 py-2.5 text-sm" title="Return to the chat page">
              ← Back to chat
            </Link>
          </div>
        </header>

        {error && (
          <div className="neu-raised p-4 mb-4 text-sm font-semibold" role="alert" style={{ color: 'var(--neu-danger)' }}>
            {error}
          </div>
        )}

        <section className="neu-raised p-5 mb-6" aria-label="How to read this page">
          <h2 className="font-bold text-lg mb-2">How to read this page</h2>
          <ul className="text-sm opacity-80 space-y-1 list-disc pl-5">
            <li><strong>Accuracy %</strong> — how much you can trust an answer. 100% means every part of the reply comes straight from your documents.</li>
            <li><strong>Blocked</strong> — questions stopped by safety checks (personal info, trick instructions, off-topic). The reason is always shown.</li>
            <li><strong>👍 / 👎 votes</strong> — tell us if an answer was good. Poor answers become test cases so future updates don't repeat the mistake. You can undo your vote with ⌫.</li>
          </ul>
        </section>

        <section className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6" aria-label="Accuracy KPIs">
          <Kpi label="Avg accuracy" value={pct(overview?.avg_accuracy_pct)} sub={`${overview?.total_requests ?? 0} requests`} tip="Overall trust score across all answers. Combines whether replies stick to your documents, answer the question, and use the best-matching sections." />
          <Kpi label="Faithfulness" value={pct(overview?.avg_faithfulness_pct)} sub="sticks to your documents" tip="Does the answer stick to what your documents actually say? Higher means fewer made-up details." />
          <Kpi label="Relevancy" value={pct(overview?.avg_relevancy_pct)} sub="answers the question" tip="Does the reply actually answer what was asked, instead of going off on a tangent?" />
          <Kpi label="Precision" value={pct(overview?.avg_precision_pct)} sub="best sections were used" tip="Were the most relevant document sections ranked at the top and used in the answer?" />
          <Kpi label="Blocked" value={String(overview?.blocked_requests ?? 0)} sub={`${overview?.block_rate_pct ?? 0}% block rate`} tip="How many questions were stopped by safety checks. A sudden jump may mean new risky uploads or probing." />
          <Kpi label="p95 latency" value={`${overview?.latency_p95_ms ?? 0}ms`} sub={`typical ${overview?.latency_p50_ms ?? 0}ms`} tip="Reply speed. 95 out of 100 replies arrive faster than this number; the typical reply takes the smaller number." />
          <Kpi label="LLM-judged" value={String(overview?.judged_requests ?? 0)} sub="second AI opinion counted" tip="How many answers got a second AI opinion a few seconds later, which sharpens the first score." />
          <Kpi label="Guardrail events" value={String(events.length)} sub="latest 50 shown below" tip="Every blocked question, with its reason. Personal details are masked here." />
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <section className="neu-raised p-5" aria-label="Accuracy over time">
            <SectionTitle helper="Each point is one hour: average trust score and how busy the system was." tip="Use this to spot bad hours. A dip usually means new documents that need better wording, or more blocked questions.">
              Accuracy % over time
            </SectionTitle>
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <LineChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="ts" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <ReTooltip />
                  <Legend />
                  <Line type="monotone" dataKey="avg_accuracy" name="Avg accuracy %" dot={false} strokeWidth={2} />
                  <Line type="monotone" dataKey="requests" name="Requests" dot={false} strokeDasharray="5 5" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="neu-raised p-5" aria-label="Blocks by category">
            <SectionTitle helper="Why questions were stopped. Click-free summary of the safety log." tip="Each bar is one safety reason. Personal-info blocks are normal; trick-instruction blocks deserve a look at who is asking.">
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5" /> Blocks by safety reason
              </span>
            </SectionTitle>
            <div style={{ height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={blockData}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <ReTooltip />
                  <Bar dataKey="count" name="Blocked" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        <section className="neu-raised p-5 mb-6" aria-label="Request log">
          <SectionTitle helper="Every question and reply, newest first. Use the filters to narrow down, and vote to mark good or bad answers." tip="Accuracy is the trust score per reply. Faith / Rel / Prec are its three ingredients. Judge is the second AI opinion, which arrives a few seconds later.">
            Requests — accuracy per response
          </SectionTitle>

          <div className="flex flex-wrap items-end gap-3 mb-4" aria-label="Request filters">
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Search
              <input
                value={fSearch}
                onChange={(e) => setFSearch(e.target.value)}
                placeholder="query or answer…"
                className={inputCls}
                title="Show only rows where the question or answer contains this text"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Safety
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)} className={inputCls} title="Allowed went through normally; Blocked was stopped by a safety check">
                <option value="all">All</option>
                <option value="allowed">Allowed</option>
                <option value="blocked">Blocked</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Block reason
              <select value={fCategory} onChange={(e) => setFCat(e.target.value)} className={inputCls} title="Only rows stopped for this safety reason">
                <option value="all">All</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Min accuracy {fMinAcc}%
              <input
                type="range" min={0} max={100} step={5} value={fMinAcc}
                onChange={(e) => setFMinAcc(Number(e.target.value))}
                className="w-32" title="Hide replies scoring below this trust level"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Vote
              <select value={fFeedback} onChange={(e) => setFFeedback(e.target.value)} className={inputCls} title="Filter by your thumbs up / down votes">
                <option value="all">All</option>
                <option value="up">👍 voted</option>
                <option value="down">👎 voted</option>
                <option value="none">Not voted</option>
              </select>
            </label>
            {filtersActive && (
              <button onClick={resetFilters} className="neu-btn px-3 py-2 text-xs" title="Clear all filters and show everything">
                Reset filters
              </button>
            )}
            <span className="text-xs opacity-60 ml-auto" aria-live="polite">
              {filtered.length} of {rows.length} shown
            </span>
          </div>

          <div className="neu-scroll overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase opacity-60">
                  <th className="p-2">Time</th>
                  <th className="p-2">Query</th>
                  <th className="p-2">Accuracy<InfoTip text="Trust score for this reply: 100% means every part comes from your documents." /></th>
                  <th className="p-2">Faith / Rel / Prec<InfoTip text="The three ingredients: sticks to documents / answers the question / used the best sections." /></th>
                  <th className="p-2">Judge<InfoTip text="Second AI opinion that arrives seconds later and can sharpen the first score." /></th>
                  <th className="p-2">Safety<InfoTip text="Allowed went through; anything else was stopped, with the reason shown." /></th>
                  <th className="p-2">Speed<InfoTip text="How long this reply took, in milliseconds." /></th>
                  <th className="p-2">Vote<InfoTip text="Was this answer good? Your vote trains future updates. ⌫ undoes your vote." /></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-t" style={{ borderColor: 'var(--neu-shadow-dark)' }}>
                    <td className="p-2 whitespace-nowrap text-xs">{new Date(r.ts).toLocaleString()}</td>
                    <td className="p-2 max-w-[280px] truncate" title={r.query}>{r.query}</td>
                    <td className="p-2 font-extrabold">{pct(r.accuracy_pct)}</td>
                    <td className="p-2 text-xs whitespace-nowrap">
                      {pct(r.faithfulness_pct)} / {pct(r.relevancy_pct)} / {pct(r.precision_pct)}
                    </td>
                    <td className="p-2 text-xs whitespace-nowrap">
                      {r.judge_faithfulness != null ? `${r.judge_faithfulness.toFixed(0)}/${(r.judge_relevancy ?? 0).toFixed(0)}` : 'pending…'}
                    </td>
                    <td className="p-2 text-xs">
                      {r.guardrail_action === 'block' ? (
                        <span className="neu-badge neu-badge-failed flex items-center gap-1 w-fit" title="Stopped by a safety check">
                          <AlertTriangle className="w-3 h-3" /> {r.guardrail_category}
                        </span>
                      ) : (
                        <span className="neu-badge neu-badge-ready flex items-center gap-1 w-fit">
                          <CheckCircle className="w-3 h-3" /> allow
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-xs">{r.latency_ms ?? '—'}ms</td>
                    <td className="p-2 text-xs whitespace-nowrap">
                      <button className="neu-btn px-2 py-1 mr-1" onClick={() => sendVote(r.id, 'up')} aria-label="Mark answer good" title="Mark this answer good">👍</button>
                      <button className="neu-btn px-2 py-1" onClick={() => sendVote(r.id, 'down')} aria-label="Mark answer poor" title="Mark this answer poor — it becomes a test case">👎</button>
                      {r.feedback && (
                        <>
                          <span className="ml-1 opacity-60" title="Your current vote">{r.feedback === 'up' ? '👍' : '👎'}</span>
                          <button className="neu-btn px-2 py-1 ml-1" onClick={() => sendVote(r.id, 'clear')} aria-label="Undo my vote" title="Undo my vote — remove it completely">⌫</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td className="p-4 opacity-60" colSpan={8}>
                    {rows.length === 0 ? 'No requests logged yet — ask something in chat.' : 'No rows match these filters.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
