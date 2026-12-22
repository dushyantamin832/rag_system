import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import AnswerText from '../../components/AnswerText'
import { Button } from '../../components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog'
import { getJson, type Source } from '../../lib/api'
import PassageList from './PassageList'
import { pct, reason, secs, type ReqRow } from './types'

interface Props {
  row: ReqRow | undefined
  onClose: () => void
  onVote: (id: string, vote: 'up' | 'down' | 'clear') => void
}

type Detail = ReqRow & { sources?: Source[] }

/** One request in full, so an admin can check the answer against the passages retrieved for it. */
export default function RequestDialog({ row, onClose, onVote }: Props) {
  const [loaded, setLoaded] = useState<{ id: string; detail: Detail | null } | null>(null)
  const id = row?.id

  useEffect(() => {
    if (!id) return
    let stale = false
    getJson<Detail>(`/metrics/requests/${id}`)
      .then((detail) => !stale && setLoaded({ id, detail }))
      .catch(() => !stale && setLoaded({ id, detail: null }))
    return () => {
      stale = true
    }
  }, [id])

  const current = loaded && loaded.id === id ? loaded : null

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      {row && (
        <DialogContent className="flex max-h-[85dvh] flex-col rounded-2xl sm:max-w-3xl">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle className="break-words text-xl font-medium leading-tight">{row.query}</DialogTitle>
            <DialogDescription>
              {new Date(row.ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {pct(row.accuracy_pct)} grounded
            </DialogDescription>
            <dl className="flex flex-wrap gap-1.5 pt-1 text-xs tabular-nums">
              {[
                ['Faithfulness', pct(row.faithfulness_pct)],
                ['Relevancy', pct(row.relevancy_pct)],
                ['Precision', pct(row.precision_pct)],
                ['Second opinion', row.judge_faithfulness != null ? `${pct(row.judge_faithfulness)} faithful, ${pct(row.judge_relevancy)} relevant` : 'pending…'],
                ['Safety', row.guardrail_action === 'block' ? `Blocked: ${reason(row.guardrail_category)}` : 'Allowed'],
                ['Speed', row.latency_ms != null ? secs(row.latency_ms) : '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-1 rounded-md border px-2 py-1">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </DialogHeader>

          <div className="fade-end min-h-0 space-y-4 overflow-y-auto pr-1" tabIndex={0} aria-label="Answer and passages">
            {!current && (
              <div className="space-y-2" aria-label="Loading">
                <div className="h-4 w-full shimmer" />
                <div className="h-4 w-11/12 shimmer" />
                <div className="h-4 w-3/4 shimmer" />
              </div>
            )}
            {current && !current.detail && (
              <p role="alert" className="text-bad">
                Could not load this request. Close and try again.
              </p>
            )}
            {current?.detail && (
              <>
                <h3 className="text-sm font-medium">Answer</h3>
                <AnswerText text={current.detail.answer} />
                <h3 className="pt-2 text-sm font-medium">Passages used</h3>
                {current.detail.sources?.length ? (
                  <PassageList sources={current.detail.sources} />
                ) : (
                  <p className="text-muted-foreground">
                    No passages recorded. The question was refused or blocked, or it was asked before passages were saved.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 border-t pt-3">
            <span className="mr-auto text-sm font-medium">Is the answer supported?</span>
            <Button variant={row.feedback === 'up' ? 'default' : 'outline'} onClick={() => onVote(row.id, row.feedback === 'up' ? 'clear' : 'up')} aria-pressed={row.feedback === 'up'}>
              <ThumbsUp /> Yes
            </Button>
            <Button variant={row.feedback === 'down' ? 'default' : 'outline'} onClick={() => onVote(row.id, row.feedback === 'down' ? 'clear' : 'down')} aria-pressed={row.feedback === 'down'}>
              <ThumbsDown /> No
            </Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}
