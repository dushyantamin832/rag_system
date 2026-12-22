import { AlertCircle, ThumbsDown, ThumbsUp } from 'lucide-react'
import AnswerText from '../../components/AnswerText'
import WaveLoader from '../../components/WaveLoader'
import type { Message } from '../../lib/api'
import { WEAK } from '../../lib/format'

interface Props {
  message: Message
  onVote: (value: 'up' | 'down') => void
}

const vote = (on: boolean) =>
  `press grid size-8 place-items-center rounded-lg ${on ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`

export default function MessageView({ message, onVote }: Props) {
  if (message.role === 'user') {
    return <h2 className="enter whitespace-pre-wrap break-words pt-2 text-xl font-semibold">{message.content}</h2>
  }
  return (
    <article className="enter space-y-4 rounded-2xl border bg-card p-5">
      {message.streaming && !message.content ? (
        <WaveLoader label={message.phase === 'write' ? 'Writing the answer…' : 'Searching your documents…'} />
      ) : (
        <AnswerText text={message.content} />
      )}
      {message.failed && (
        <p role="alert" className="flex items-start gap-2 text-sm text-bad">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          VYAS couldn’t finish this answer. Check that the backend and model are running, then ask again.
        </p>
      )}
      {!message.streaming && message.request_id && (
        <div className="flex items-center gap-1 border-t pt-3 text-sm">
          {message.accuracy_pct != null && (
            <span
              className={`mr-auto inline-flex animate-in items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums fade-in zoom-in-95 ${
                message.accuracy_pct < WEAK ? 'bg-tint text-foreground' : 'bg-good/10 text-good'
              }`}
              title="How closely the answer matches the retrieved passages"
            >
              {message.accuracy_pct < WEAK && <span className="hatch-chip" aria-hidden />}
              {message.accuracy_pct.toFixed(0)}% grounded
            </span>
          )}
          <button type="button" className={vote(message.vote === 'up')} onClick={() => onVote('up')} aria-label="Good answer" aria-pressed={message.vote === 'up'}>
            <ThumbsUp key={String(message.vote === 'up')} className={`size-4 ${message.vote === 'up' ? 'animate-[pop_.35s_ease-out]' : ''}`} />
          </button>
          <button type="button" className={vote(message.vote === 'down')} onClick={() => onVote('down')} aria-label="Poor answer" aria-pressed={message.vote === 'down'}>
            <ThumbsDown key={String(message.vote === 'down')} className={`size-4 ${message.vote === 'down' ? 'animate-[pop_.35s_ease-out]' : ''}`} />
          </button>
        </div>
      )}
    </article>
  )
}
