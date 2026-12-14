import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip as ReTooltip, XAxis, YAxis } from 'recharts'
import InfoTip from './InfoTip'
import type { Bucket, GuardEvent } from './types'

const axis = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' }
const tooltip = { background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 6 }

export function SectionTitle({ title, helper, tip }: { title: string; helper: string; tip: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold">
        {title}
        <InfoTip text={tip} />
      </h2>
      <p className="text-sm text-muted-foreground">{helper}</p>
    </div>
  )
}

export default function Charts({ series, events }: { series: Bucket[]; events: GuardEvent[] }) {
  const counts: Record<string, number> = {}
  events.forEach((e) => {
    const c = e.category || 'unknown'
    counts[c] = (counts[c] || 0) + 1
  })
  const blocks = Object.entries(counts).map(([name, count]) => ({ name, count }))

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section aria-label="Groundedness over time">
        <SectionTitle title="Grounded % over time" helper="Each point is one hour: average groundedness and how busy the system was." tip="Use this to spot bad hours. A dip usually means new documents that need better wording, or more blocked questions." />
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={series}>
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="ts" tick={axis} tickFormatter={(t: string) => (t.length > 11 ? `${t.slice(5, 10)} ${t.slice(11, 13)}:00` : t)} />
              <YAxis yAxisId="pct" domain={[0, 100]} tick={axis} />
              <YAxis yAxisId="count" orientation="right" allowDecimals={false} tick={axis} />
              <ReTooltip contentStyle={tooltip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line yAxisId="pct" type="linear" isAnimationActive={false} dataKey="avg_accuracy" name="Avg grounded %" stroke="hsl(var(--primary))" strokeWidth={2} />
              <Line yAxisId="count" type="linear" isAnimationActive={false} dataKey="requests" name="Requests" stroke="var(--chart-2)" strokeDasharray="5 5" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section aria-label="Blocks by category">
        <SectionTitle title="Blocks by safety reason" helper="Why questions were stopped. A summary of the safety log." tip="Each bar is one safety reason. Personal-info blocks are normal; trick-instruction blocks deserve a look at who is asking." />
        <div className="h-64">
          {blocks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No questions have been blocked.</p>
          ) : (
          <ResponsiveContainer>
            <BarChart data={blocks}>
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="name" tick={axis} />
              <YAxis allowDecimals={false} tick={axis} />
              <ReTooltip contentStyle={tooltip} cursor={{ fill: 'hsl(var(--muted))' }} />
              <Bar dataKey="count" name="Blocked" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
          )}
        </div>
      </section>
    </div>
  )
}
