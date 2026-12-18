/** Bars rising and falling in a travelling wave: VYAS is searching. */
export default function WaveLoader({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
      <span className="flex h-6 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: 22 }, (_, i) => (
          <span
            key={i}
            className="h-full w-[3px] origin-center rounded-full bg-foreground"
            style={{ animation: 'wave 1.1s ease-in-out infinite', animationDelay: `${i * -0.07}s`, opacity: 0.35 + 0.65 * Math.sin((i / 21) * Math.PI) }}
          />
        ))}
      </span>
      {label}
    </div>
  )
}
