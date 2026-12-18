import type { Source } from '../../lib/api'
import { reflow } from '../../lib/format'

/** The excerpts behind one answer, numbered in retrieval order. */
export default function PassageList({ sources }: { sources: Source[] }) {
  return (
    <ol className="space-y-4">
      {sources.map((source, i) => (
        <li key={i} className="enter rounded-xl border bg-reader px-5 py-4" style={{ '--i': i } as React.CSSProperties}>
          <div className="mb-2 flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground">
            <span className="break-words">
              <span className="font-mono text-foreground">{String(i + 1).padStart(2, '0')}</span> · Passage {source.chunk_index + 1} · {source.filename}
            </span>
            <span className="tabular-nums">
              {source.score > 0 ? `relevance ${Math.round(source.score * 100)}%` : 'keyword match'}
            </span>
          </div>
          <p className="whitespace-pre-wrap break-words leading-relaxed">{reflow(source.content_preview)}</p>
        </li>
      ))}
    </ol>
  )
}
