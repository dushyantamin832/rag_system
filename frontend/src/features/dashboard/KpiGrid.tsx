import InfoTip from './InfoTip'
import { pct, type Overview } from './types'

export default function KpiGrid({ overview, eventCount }: { overview: Overview | null; eventCount: number }) {
  const kpis = [
    ['Avg groundedness', pct(overview?.avg_accuracy_pct), `${overview?.total_requests ?? 0} requests`, 'Overall groundedness score across all answers. Combines whether replies stick to your documents, answer the question, and use the best-matching sections.'],
    ['Faithfulness', pct(overview?.avg_faithfulness_pct), 'sticks to your documents', 'Does the answer stick to what your documents actually say? Higher means fewer made-up details.'],
    ['Relevancy', pct(overview?.avg_relevancy_pct), 'answers the question', 'Does the reply actually answer what was asked, instead of going off on a tangent?'],
    ['Precision', pct(overview?.avg_precision_pct), 'best sections were used', 'Were the most relevant document sections ranked at the top and used in the answer?'],
    ['Blocked', String(overview?.blocked_requests ?? 0), `${overview?.block_rate_pct ?? 0}% block rate`, 'How many questions were stopped by safety checks. A sudden jump may mean new risky uploads or probing.'],
    ['p95 latency', `${overview?.latency_p95_ms ?? 0}ms`, `typical ${overview?.latency_p50_ms ?? 0}ms`, 'Reply speed. 95 out of 100 replies arrive faster than this number; the typical reply takes the smaller number.'],
    ['LLM-judged', String(overview?.judged_requests ?? 0), 'second AI opinion counted', 'How many answers got a second AI opinion a few seconds later, which sharpens the first score.'],
    ['Guardrail events', String(eventCount), 'latest 50', 'Every blocked question, with its reason. Personal details are masked here.'],
  ]
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-4" aria-label="Quality KPIs">
      {kpis.map(([label, value, sub, tip]) => (
        <div key={label} className="bg-card p-4">
          <p className="text-sm font-bold">
            {label}
            <InfoTip text={tip} />
          </p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
          <p className="text-sm text-muted-foreground">{sub}</p>
        </div>
      ))}
    </section>
  )
}
