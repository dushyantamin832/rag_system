import type { Source } from '../../lib/api'
import { inkClass } from '../../lib/format'

/** The excerpts behind one answer, each marked in the same ink as its chip. */
export default function PassageList({ sources, focus, idPrefix }: { sources: Source[]; focus: number; idPrefix: string }) {
  return (
    <ol className="space-y-4">
      {sources.map((source, i) => (
        <li
          key={i}
          id={`${idPrefix}-${i}`}
          className={`rounded-md border bg-card px-6 py-5 ${focus === i ? 'border-foreground' : ''}`}
        >
          <div className="mb-2 flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground">
            <span className="break-all">
              <strong className="text-foreground">Passage {source.chunk_index + 1}</strong> · {source.filename}
            </span>
            <span className="tabular-nums">
              {source.score > 0 ? `relevance ${Math.round(source.score * 100)}%` : 'keyword match'}
            </span>
          </div>
          <p className="whitespace-pre-wrap break-words text-lg leading-loose">
            <mark className={inkClass(i)}>{source.content_preview}</mark>
          </p>
        </li>
      ))}
    </ol>
  )
}
