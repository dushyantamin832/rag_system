import { AlertCircle, ThumbsDown, ThumbsUp } from 'lucide-react'
import AnswerText from '../../components/AnswerText'
import WaveLoader from '../../components/WaveLoader'
import type { Message } from '../../lib/api'

interface Props {
  message: Message
  onVote: (value: 'up' | 'down') => void
}

const vote = (on: boolean) =>
  `rounded-md p-1.5 transition-colors ${on ? 'bg-tint text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`

export default function MessageView({ message, onVote }: Props) {
  if (message.role === 'user') {
    return (
      <h2 className="whitespace-pre-wrap break-words border-t pt-8 text-xl font-semibold first:border-t-0 first:pt-0">
        {message.content}
      </h2>
    )
  }
  return (
    <article className="space-y-3 animate-[rise_.4s_ease-out_both]">
      {message.streaming && !message.content ? (
        <WaveLoader label={message.phase === 'write' ? 'Writing the answer…' : 'Searching your documents…'} />
      ) : (
        <AnswerText text={message.content} />
      )}
      {message.failed && (
        <p role="alert" className="flex items-start gap-2 text-sm text-bad">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          VYAS couldn’t finish this answer. Check that the backend and model are running, then ask again.
        </p>
      )}
      {!message.streaming && message.request_id && (
        <div className="flex items-center gap-1 text-sm">
          {message.accuracy_pct != null && (
            <span
              className="mr-2 rounded-full bg-tint px-2.5 py-0.5 text-xs font-medium tabular-nums text-primary"
              title="How closely the answer matches the retrieved passages"
            >
              {message.accuracy_pct.toFixed(0)}% grounded
            </span>
          )}
          <button type="button" className={vote(message.vote === 'up')} onClick={() => onVote('up')} aria-label="Good answer" aria-pressed={message.vote === 'up'}>
            <ThumbsUp className="h-4 w-4" />
          </button>
          <button type="button" className={vote(message.vote === 'down')} onClick={() => onVote('down')} aria-label="Poor answer" aria-pressed={message.vote === 'down'}>
            <ThumbsDown className="h-4 w-4" />
          </button>
        </div>
      )}
    </article>
  )
}
