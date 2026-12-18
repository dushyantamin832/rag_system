import { ArrowRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { Bucket, Overview } from './types'

const WEAK = 70 // an hour whose average grounded score is below this is hatched

function HourBars({ series }: { series: Bucket[] }) {
  // The last 7 hours ending now, empty hours included. Buckets are keyed by UTC hour ("YYYY-MM-DDTHH").
  const byHour = new Map(series.map((h) => [h.ts, h]))
  const now = Date.now()
  const hours = Array.from({ length: 7 }, (_, k) => {
    const key = new Date(now - (6 - k) * 3_600_000).toISOString().slice(0, 13)
    return byHour.get(key) ?? { ts: key, requests: 0, avg_accuracy: null, p50_latency: null }
  })
  const top = Math.max(1, ...hours.map((h) => h.requests))
  const max = top + (top % 2) // even, so the middle tick is a whole number
  return (
    <figure className="min-w-0">
      <figcaption className="mb-3 text-sm font-medium">Requests per hour</figcaption>
      {series.length === 0 ? (
        <p className="grid h-32 place-items-center text-sm text-muted-foreground">No requests yet</p>
      ) : (
        <div className="flex h-32 gap-3">
          <div className="flex flex-col justify-between pb-5 text-[11px] tabular-nums text-muted-foreground" aria-hidden>
            <span>{max}</span>
            <span>{Math.round(max / 2)}</span>
            <span>0</span>
          </div>
          {hours.map((h, i) => {
            const weak = h.avg_accuracy != null && h.avg_accuracy < WEAK
            const label = new Date(`${h.ts}:00:00Z`).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            return (
              <div key={h.ts} className="group flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <div className="relative flex w-full flex-1 items-end justify-center">
                  <span className="pointer-events-none absolute -top-6 whitespace-nowrap rounded-md bg-foreground px-1.5 py-0.5 text-[11px] text-background opacity-0 transition-opacity group-hover:opacity-100">
                    {h.requests} · {h.avg_accuracy == null ? '—' : `${Math.round(h.avg_accuracy)}%`}
                  </span>
                  <div
                    className={`w-full max-w-7 origin-bottom rounded-t-[4px] transition-[filter] group-hover:brightness-125 ${weak ? 'hatch border border-foreground/50' : 'bg-foreground'}`}
                    style={{ height: h.requests ? `${Math.max(4, (h.requests / max) * 100)}%` : '2px', opacity: h.requests ? 1 : 0.25, animation: `grow-y .6s cubic-bezier(.3,.7,.2,1) ${i * 60}ms both` } as CSSProperties}
                    role="img"
                    aria-label={`${label}: ${h.requests} requests, ${h.avg_accuracy == null ? 'no score' : `${Math.round(h.avg_accuracy)}% grounded`}`}
                  />
                </div>
                <span className="text-[11px] tabular-nums text-muted-foreground">{label}</span>
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="hatch inline-block size-2.5 rounded-sm border border-foreground/50" aria-hidden /> Average grounded below {WEAK}%
      </p>
    </figure>
  )
}

function Gauge({ value }: { value: number | null }) {
  const n = 40
  const on = value == null ? 0 : Math.round((value / 100) * n)
  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 220 124" className="w-full max-w-[15rem]" role="img" aria-label={`Average grounded ${value == null ? 'not available' : `${Math.round(value)}%`}`}>
        {Array.from({ length: n }, (_, i) => {
          const a = Math.PI - (i / (n - 1)) * Math.PI
          const [c, s] = [Math.cos(a), Math.sin(a)]
          const lit = i < on
          return (
            <line
              key={i}
              x1={110 + c * 74}
              y1={114 - s * 74}
              x2={110 + c * 98}
              y2={114 - s * 98}
              strokeWidth={2}
              strokeLinecap="round"
              className={lit ? 'stroke-foreground' : 'stroke-foreground/15'}
              style={lit ? { animation: `tick-on .3s ease-out ${i * 22}ms both` } : undefined}
            />
          )
        })}
      </svg>
      <div className="-mt-14 text-center">
        <p className="text-3xl font-semibold tabular-nums tracking-tight">{value == null ? '—' : `${Math.round(value)}%`}</p>
        <figcaption className="text-xs text-muted-foreground">Average grounded</figcaption>
      </div>
    </figure>
  )
}

function Stat({ value, label, action, onClick }: { value: string; label: string; action: string; onClick: () => void }) {
  return (
    <div className="flex flex-col justify-between gap-6">
      <p className="text-4xl font-semibold tabular-nums tracking-tight">{value}</p>
      <button type="button" onClick={onClick} className="press group flex items-end justify-between gap-3 text-left text-sm text-muted-foreground hover:text-foreground" aria-label={action}>
        <span className="max-w-[12ch]">{label}</span>
        <ArrowRight className="size-5 shrink-0 text-foreground transition-transform duration-200 group-hover:translate-x-1" aria-hidden />
      </button>
    </div>
  )
}

interface Props {
  overview: Overview | null
  series: Bucket[]
  needsReview: number
  onShow: (column: 'review' | 'blocked') => void
}

/** Headline numbers on the cream band. */
export default function StatsBand({ overview, series, needsReview, onShow }: Props) {
  if (!overview) {
    return (
      <div className="grid gap-8 md:grid-cols-[1.4fr_1fr_0.8fr_0.8fr]" aria-busy>
        <div className="h-40 shimmer" />
        <div className="h-40 shimmer" />
        <div className="h-40 shimmer" />
        <div className="h-40 shimmer" />
      </div>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-x-8 gap-y-8 md:grid-cols-[1.4fr_1fr_0.8fr_0.8fr]">
      <div className="col-span-2 md:col-span-1">
        <HourBars series={series} />
      </div>
      <div className="col-span-2 md:col-span-1">
        <Gauge value={overview.avg_accuracy_pct} />
      </div>
      <Stat value={String(needsReview)} label="Answers waiting for review" action="Show answers waiting for review" onClick={() => onShow('review')} />
      <Stat value={String(overview.blocked_requests)} label="Questions blocked by safety" action="Show blocked questions" onClick={() => onShow('blocked')} />
    </div>
  )
}
