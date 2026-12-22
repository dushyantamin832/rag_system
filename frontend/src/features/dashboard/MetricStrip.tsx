import InfoTip from './InfoTip'
import { pct, secs, type Overview } from './types'

/** The three ingredients of the grounded score, plus speed and second-opinion coverage. */
export default function MetricStrip({ overview }: { overview: Overview | null }) {
  const bars: [string, number | null | undefined, string][] = [
    ['Faithfulness', overview?.avg_faithfulness_pct, 'Does the answer stick to what your documents actually say? Higher means fewer made-up details.'],
    ['Relevancy', overview?.avg_relevancy_pct, 'Does the reply actually answer what was asked, instead of going off on a tangent?'],
    ['Precision', overview?.avg_precision_pct, 'Were the most relevant document sections ranked at the top and used in the answer?'],
  ]
  const plain: [string, string, string, string][] = [
    ['Slow replies', secs(overview?.latency_p95_ms ?? 0), `typical ${secs(overview?.latency_p50_ms ?? 0)}`, '95 out of 100 replies arrive faster than this number; the typical reply takes the smaller number.'],
    ['Second opinion', String(overview?.judged_requests ?? 0), `of ${overview?.total_requests ?? 0} requests`, 'How many answers got a second AI opinion a few seconds later, which sharpens the first score.'],
  ]
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border md:grid-cols-5" aria-label="Quality metrics">
      {bars.map(([label, value, tip]) => (
        <div key={label} className="bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {label}
            <InfoTip text={tip} />
          </p>
          <p className="mt-1 text-2xl font-medium tabular-nums tracking-tight">{overview ? pct(value) : <span className="block h-7 w-14 shimmer" />}</p>
        </div>
      ))}
      {plain.map(([label, value, sub, tip]) => (
        <div key={label} className="bg-card p-4 last:col-span-2 md:last:col-span-1">
          <p className="text-xs font-medium text-muted-foreground">
            {label}
            <InfoTip text={tip} />
          </p>
          <p className="mt-1 text-2xl font-medium tabular-nums tracking-tight">{overview ? value : <span className="block h-7 w-14 shimmer" />}</p>
          <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
        </div>
      ))}
    </section>
  )
}
