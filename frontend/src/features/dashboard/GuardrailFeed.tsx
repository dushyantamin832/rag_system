import { reason, type GuardEvent } from './types'

/** Latest blocked questions, newest first. Personal details arrive already masked. */
export default function GuardrailFeed({ events }: { events: GuardEvent[] }) {
  return (
    <section className="space-y-2" aria-label="Guardrail feed">
      <h2 className="text-sm font-medium">Guardrail feed</h2>
      {events.length === 0 ? (
        <p className="text-xs text-muted-foreground">No questions have been blocked</p>
      ) : (
        <ol>
          {events.slice(0, 12).map((e, i) => (
            <li key={e.id} className="enter border-t py-2.5 text-xs" style={{ '--i': i } as React.CSSProperties}>
              <p className="flex items-center justify-between gap-2">
                <span className="rounded bg-bad/10 px-1.5 py-0.5 font-medium text-bad">{reason(e.category)}</span>
                <time className="tabular-nums text-muted-foreground" dateTime={e.ts}>
                  {new Date(e.ts).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </time>
              </p>
              <p className="mt-1 line-clamp-2 break-words text-muted-foreground">{e.query}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
