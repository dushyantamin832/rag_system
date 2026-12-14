import InfoTip from './InfoTip'
import { pct, type Overview } from './types'

export default function KpiGrid({ overview, eventCount, loading }: { overview: Overview | null; eventCount: number; loading: boolean }) {
  const kpis = [
    ['Avg groundedness', pct(overview?.avg_accuracy_pct), `${overview?.total_requests ?? 0} ${overview?.total_requests === 1 ? 'request' : 'requests'}`, 'Overall groundedness score across all answers. Combines whether replies stick to your documents, answer the question, and use the best-matching sections.'],
    ['Faithfulness', pct(overview?.avg_faithfulness_pct), 'sticks to your documents', 'Does the answer stick to what your documents actually say? Higher means fewer made-up details.'],
    ['Relevancy', pct(overview?.avg_relevancy_pct), 'answers the question', 'Does the reply actually answer what was asked, instead of going off on a tangent?'],
    ['Precision', pct(overview?.avg_precision_pct), 'best sections were used', 'Were the most relevant document sections ranked at the top and used in the answer?'],
    ['Blocked', String(overview?.blocked_requests ?? 0), `${overview?.block_rate_pct ?? 0}% block rate`, 'How many questions were stopped by safety checks. A sudden jump may mean new risky uploads or probing.'],
    ['p95 latency', `${overview?.latency_p95_ms ?? 0}ms`, `typical ${overview?.latency_p50_ms ?? 0}ms`, 'Reply speed. 95 out of 100 replies arrive faster than this number; the typical reply takes the smaller number.'],
    ['LLM-judged', String(overview?.judged_requests ?? 0), 'second AI opinion counted', 'How many answers got a second AI opinion a few seconds later, which sharpens the first score.'],
    ['Guardrail events', String(eventCount), 'latest 50', 'Every blocked question, with its reason. Personal details are masked here.'],
  ]
  return (
    <section className="grid grid-cols-2 border-y md:grid-cols-4" aria-label="Quality KPIs" aria-busy={loading}>
      {kpis.map(([label, value, sub, tip], i) => (
        <div key={label} className={`px-4 py-5 ${i % 2 ? 'border-l' : ''} ${i % 4 ? 'md:border-l' : 'md:border-l-0'} ${i >= 2 ? 'border-t' : ''} ${i >= 4 ? 'md:border-t' : 'md:border-t-0'}`}>
          <p className="text-xs font-medium text-muted-foreground">
            {label}
            <InfoTip text={tip} />
          </p>
          {loading ? (
            <>
              <div className="mt-2 h-8 w-20 shimmer" />
              <div className="mt-2 h-3 w-24 shimmer" />
            </>
          ) : (
            <>
              <p className={`mt-1 text-3xl font-semibold tabular-nums tracking-tight ${i === 0 ? 'text-primary' : ''}`}>{value}</p>
              <p className="text-xs text-muted-foreground">{sub}</p>
            </>
          )}
        </div>
      ))}
    </section>
  )
}
