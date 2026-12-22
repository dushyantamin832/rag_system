export interface Overview {
  total_requests: number
  blocked_requests: number
  block_rate_pct: number
  avg_accuracy_pct: number | null
  avg_faithfulness_pct: number | null
  avg_relevancy_pct: number | null
  avg_precision_pct: number | null
  judged_requests: number
  latency_p50_ms: number
  latency_p95_ms: number
}

export interface ReqRow {
  id: string
  ts: string
  session_id: string
  query: string
  answer: string
  guardrail_action: string | null
  guardrail_category: string | null
  faithfulness_pct: number | null
  relevancy_pct: number | null
  precision_pct: number | null
  accuracy_pct: number | null
  judge_faithfulness: number | null
  judge_relevancy: number | null
  latency_ms: number | null
  feedback: string | null
}

export interface Bucket {
  ts: string
  requests: number
  avg_accuracy: number | null
  p50_latency: number | null
}

export interface GuardEvent {
  id: string
  ts: string
  category: string | null
  query: string
  session_id: string
}

export const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`

/** A guardrail category in plain words: "off_topic" becomes "Off topic". */
export const reason = (category: string | null) => {
  if (category === 'pii') return 'Personal info'
  const words = (category ?? 'unknown').replaceAll('_', ' ')
  return words[0].toUpperCase() + words.slice(1)
}

export const pct = (v: number | null | undefined) => (v == null ? '—' : `${v.toFixed(0)}%`)
