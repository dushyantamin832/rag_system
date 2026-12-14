import type { GuardEvent } from './types'

/** Latest blocked questions, newest first. Personal details arrive already masked. */
export default function GuardrailFeed({ events }: { events: GuardEvent[] }) {
  return (
    <section className="space-y-2" aria-label="Guardrail feed">
      <h2 className="text-sm font-semibold">Guardrail feed</h2>
      {events.length === 0 ? (
        <p className="text-xs text-muted-foreground">No questions have been blocked.</p>
      ) : (
        <ol>
          {events.slice(0, 12).map((e) => (
            <li key={e.id} className="border-t py-2 text-xs">
              <p className="flex justify-between gap-2">
                <span className="font-medium text-bad">{e.category ?? 'unknown'}</span>
                <time className="tabular-nums text-muted-foreground" dateTime={e.ts}>
                  {new Date(e.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>
              </p>
              <p className="mt-0.5 line-clamp-2 break-words text-muted-foreground">{e.query}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
