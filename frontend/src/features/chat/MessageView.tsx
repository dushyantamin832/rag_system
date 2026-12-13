import { AlertCircle, CheckCircle2, Loader2, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Button } from '../../components/ui/button'
import type { Message } from '../../lib/api'
import { inkClass, splitFences } from '../../lib/format'

interface Props {
  message: Message
  selected: boolean
  onShowPassage: (index: number) => void
  onVote: (value: 'up' | 'down') => void
}

export default function MessageView({ message, selected, onShowPassage, onVote }: Props) {
  if (message.role === 'user') {
    return <h2 className="whitespace-pre-wrap break-words pt-4 text-xl font-bold first:pt-0">{message.content}</h2>
  }
  return (
    <article className="space-y-3">
      {splitFences(message.content).map((part, i) =>
        part.code ? (
          <pre key={i} className="whitespace-pre-wrap break-all rounded-md bg-muted p-4 font-mono text-sm">
            {part.text}
          </pre>
        ) : (
          <p key={i} className="max-w-[68ch] whitespace-pre-wrap break-words">
            {part.text}
          </p>
        ),
      )}
      {message.streaming && !message.content && (
        <p className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reading your documents…
        </p>
      )}
      {message.failed && (
        <p role="alert" className="flex items-start gap-2 text-bad">
          <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden />
          VYAS couldn’t finish this answer. Check that the backend and model are running, then ask again.
        </p>
      )}
      {!!message.sources?.length && (
        <div className="flex flex-wrap gap-2">
          {message.sources.map((source, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onShowPassage(i)}
              aria-pressed={selected}
              title={source.filename}
              className={`chip ${inkClass(i)}`}
            >
              Passage {source.chunk_index + 1}
            </button>
          ))}
        </div>
      )}
      {!message.streaming && message.request_id && (
        <div className="flex flex-wrap items-center gap-1 text-sm">
          {message.accuracy_pct != null && (
            <span
              className="mr-2 flex items-center gap-1 tabular-nums"
              title="Blended accuracy: faithfulness-weighted groundedness score"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden />
              {message.accuracy_pct.toFixed(0)}% accurate
            </span>
          )}
          <Button variant={message.vote === 'up' ? 'default' : 'ghost'} size="icon" onClick={() => onVote('up')} aria-label="Good answer" aria-pressed={message.vote === 'up'}>
            <ThumbsUp />
          </Button>
          <Button variant={message.vote === 'down' ? 'default' : 'ghost'} size="icon" onClick={() => onVote('down')} aria-label="Poor answer" aria-pressed={message.vote === 'down'}>
            <ThumbsDown />
          </Button>
        </div>
      )}
    </article>
  )
}
