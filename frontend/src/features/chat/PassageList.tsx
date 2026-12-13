import { useEffect, useRef } from 'react'
import type { Source } from '../../lib/api'
import { inkClass, reflow } from '../../lib/format'

/** The excerpts behind one answer, each marked in the same ink as its chip. */
export default function PassageList({ sources, focus, picked }: { sources: Source[]; focus: number; picked: object | null }) {
  const list = useRef<HTMLOListElement>(null)
  // Runs on mount too, so the mobile sheet opens on the tapped passage.
  useEffect(() => {
    if (focus >= 0) list.current?.children[focus]?.scrollIntoView({ block: 'nearest' })
  }, [focus, picked])

  return (
    <ol ref={list} className="space-y-4">
      {sources.map((source, i) => (
        <li
          key={i}
          className={`rounded-md border-2 bg-card px-6 py-5 ${focus === i ? 'border-foreground' : 'border-border'}`}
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
            <mark className={inkClass(i)}>{reflow(source.content_preview)}</mark>
          </p>
        </li>
      ))}
    </ol>
  )
}
