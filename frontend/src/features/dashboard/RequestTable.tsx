import { AlertTriangle, CheckCircle2, ThumbsDown, ThumbsUp, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/button'
import { SectionTitle } from './Charts'
import InfoTip from './InfoTip'
import RequestDialog from './RequestDialog'
import { pct, type ReqRow } from './types'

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

export default function RequestTable({ rows, total, onVote }: { rows: ReqRow[]; total: number; onVote: (id: string, vote: 'up' | 'down' | 'clear') => void }) {
  const [openId, setOpenId] = useState<string | null>(null)

  return (
    <section aria-label="Request log">
      <SectionTitle title="Requests: groundedness per response" helper="Every question and reply, newest first. Open one to check its answer against the passages it was built from." tip="Grounded is the score per reply. Faith / Rel / Prec are its three ingredients. Judge is the second AI opinion, which arrives a few seconds later." />

      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-y text-left text-xs text-muted-foreground">
              {COLUMNS.map(([name, tip]) => (
                <th key={name} className="whitespace-nowrap px-2 py-2.5 font-medium">
                  {name}
                  {tip && <InfoTip text={tip} />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b transition-colors hover:bg-reader">
                <td className="whitespace-nowrap p-2 text-muted-foreground">{new Date(r.ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                <td className="max-w-[280px] truncate p-2" title={r.query}>{r.query}</td>
                <td className="p-2">
                  <Button variant="outline" size="sm" onClick={() => setOpenId(r.id)} aria-label={`View answer and passages for: ${r.query}`}>
                    View
                  </Button>
                </td>
                <td className="p-2 font-semibold">{pct(r.accuracy_pct)}</td>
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
            {rows.length === 0 && (
              <tr>
                <td className="p-4 text-muted-foreground" colSpan={COLUMNS.length}>
                  {total === 0 ? 'No requests logged yet. Ask something in chat.' : 'No rows match these filters.'}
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
