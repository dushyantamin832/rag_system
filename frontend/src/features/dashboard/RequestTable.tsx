import { AlertTriangle, CheckCircle2, ThumbsDown, ThumbsUp, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { SectionTitle } from './Charts'
import InfoTip from './InfoTip'
import RequestDialog from './RequestDialog'
import { pct, type ReqRow } from './types'

const field = 'min-w-0 rounded-md border bg-background px-3 py-2 text-sm font-normal'

const COLUMNS: [string, string?][] = [
  ['Time'],
  ['Query'],
  ['Passages', 'Open the full answer and the document passages it was built from.'],
  ['Grounded', 'How closely this reply matches the retrieved passages.'],
  ['Faith / Rel / Prec', 'The three ingredients: sticks to documents / answers the question / used the best sections.'],
  ['Judge', 'Second AI opinion that arrives seconds later and can sharpen the first score.'],
  ['Safety', 'Allowed went through; anything else was stopped, with the reason shown.'],
  ['Speed', 'How long this reply took, in milliseconds.'],
  ['Vote', 'Was this answer good? Your vote marks test cases. Undo removes your vote.'],
]

export default function RequestTable({ rows, onVote }: { rows: ReqRow[]; onVote: (id: string, vote: 'up' | 'down' | 'clear') => void }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [category, setCategory] = useState('all')
  const [minAcc, setMinAcc] = useState(0)
  const [feedback, setFeedback] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const categories = [...new Set(rows.map((r) => r.guardrail_category).filter((c): c is string => !!c))]
  const q = search.trim().toLowerCase()
  const filtered = rows.filter(
    (r) =>
      (!q || r.query.toLowerCase().includes(q) || r.answer.toLowerCase().includes(q)) &&
      (status === 'all' || (r.guardrail_action === 'block') === (status === 'blocked')) &&
      (category === 'all' || r.guardrail_category === category) &&
      (!minAcc || (r.accuracy_pct != null && r.accuracy_pct >= minAcc)) &&
      (feedback === 'all' || (feedback === 'none' ? !r.feedback : r.feedback === feedback)),
  )
  const active = search !== '' || status !== 'all' || category !== 'all' || minAcc > 0 || feedback !== 'all'
  const reset = () => {
    setSearch('')
    setStatus('all')
    setCategory('all')
    setMinAcc(0)
    setFeedback('all')
  }

  return (
    <section className="rounded-lg border bg-card p-5" aria-label="Request log">
      <SectionTitle title="Requests: groundedness per response" helper="Every question and reply, newest first. Use the filters to narrow down, and vote to mark good or bad answers." tip="Grounded is the score per reply. Faith / Rel / Prec are its three ingredients. Judge is the second AI opinion, which arrives a few seconds later." />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-bold">
          Search
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="query or answer…" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          Safety
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={field}>
            <option value="all">All</option>
            <option value="allowed">Allowed</option>
            <option value="blocked">Blocked</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          Block reason
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
            <option value="all">All</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          Min grounded {minAcc}%
          <input type="range" min={0} max={100} step={5} value={minAcc} onChange={(e) => setMinAcc(Number(e.target.value))} className="w-32 accent-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          Vote
          <select value={feedback} onChange={(e) => setFeedback(e.target.value)} className={field}>
            <option value="all">All</option>
            <option value="up">Voted good</option>
            <option value="down">Voted poor</option>
            <option value="none">Not voted</option>
          </select>
        </label>
        {active && (
          <Button variant="outline" onClick={reset}>
            Reset filters
          </Button>
        )}
        <span className="ml-auto text-sm text-muted-foreground" aria-live="polite">
          {filtered.length} of {rows.length} shown
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b-2 border-foreground text-left">
              {COLUMNS.map(([name, tip]) => (
                <th key={name} className="whitespace-nowrap p-2">
                  {name}
                  {tip && <InfoTip text={tip} />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="whitespace-nowrap p-2">{new Date(r.ts).toLocaleString()}</td>
                <td className="max-w-[280px] truncate p-2" title={r.query}>{r.query}</td>
                <td className="p-2">
                  <Button variant="outline" size="sm" onClick={() => setOpenId(r.id)} aria-label={`View answer and passages for: ${r.query}`}>
                    View
                  </Button>
                </td>
                <td className="p-2 font-bold">{pct(r.accuracy_pct)}</td>
                <td className="whitespace-nowrap p-2">
                  {pct(r.faithfulness_pct)} / {pct(r.relevancy_pct)} / {pct(r.precision_pct)}
                </td>
                <td className="whitespace-nowrap p-2">
                  {r.judge_faithfulness != null ? `${r.judge_faithfulness.toFixed(0)}/${(r.judge_relevancy ?? 0).toFixed(0)}` : 'pending…'}
                </td>
                <td className="p-2">
                  {r.guardrail_action === 'block' ? (
                    <span className="flex items-center gap-1 text-bad">
                      <AlertTriangle className="h-4 w-4" aria-hidden /> {r.guardrail_category}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-good">
                      <CheckCircle2 className="h-4 w-4" aria-hidden /> allow
                    </span>
                  )}
                </td>
                <td className="p-2">{r.latency_ms ?? '—'}ms</td>
                <td className="whitespace-nowrap p-2">
                  <Button variant={r.feedback === 'up' ? 'default' : 'ghost'} size="icon" onClick={() => onVote(r.id, 'up')} aria-label="Mark answer good" aria-pressed={r.feedback === 'up'}>
                    <ThumbsUp />
                  </Button>
                  <Button variant={r.feedback === 'down' ? 'default' : 'ghost'} size="icon" onClick={() => onVote(r.id, 'down')} aria-label="Mark answer poor" aria-pressed={r.feedback === 'down'}>
                    <ThumbsDown />
                  </Button>
                  {r.feedback && (
                    <Button variant="ghost" size="icon" onClick={() => onVote(r.id, 'clear')} aria-label="Undo my vote">
                      <Undo2 />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td className="p-4 text-muted-foreground" colSpan={COLUMNS.length}>
                  {rows.length === 0 ? 'No requests logged yet. Ask something in chat.' : 'No rows match these filters.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <RequestDialog row={rows.find((r) => r.id === openId)} onClose={() => setOpenId(null)} onVote={onVote} />
    </section>
  )
}
