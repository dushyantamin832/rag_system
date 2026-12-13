import type { Source } from '../../lib/api'
import { inkClass, reflow } from '../../lib/format'

/** The excerpts behind one answer, each marked in its own ink. */
export default function PassageList({ sources }: { sources: Source[] }) {
  return (
    <ol className="space-y-4">
      {sources.map((source, i) => (
        <li key={i} className="rounded-md border-2 bg-card px-5 py-4">
          <div className="mb-2 flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground">
            <span className="break-all">
              <strong className="text-foreground">Passage {source.chunk_index + 1}</strong> · {source.filename}
            </span>
            <span className="tabular-nums">
              {source.score > 0 ? `relevance ${Math.round(source.score * 100)}%` : 'keyword match'}
            </span>
          </div>
          <p className="whitespace-pre-wrap break-words leading-loose">
            <mark className={inkClass(i)}>{reflow(source.content_preview)}</mark>
          </p>
        </li>
      ))}
    </ol>
  )
}
