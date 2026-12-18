import { useEffect, useState } from 'react'

const KEY = 'vyas-intro-seen'

function Cover() {
  return (
    <div className="flex h-dvh w-screen flex-col items-center justify-center gap-3 bg-background">
      <span className="h-1 w-12 rounded-full bg-foreground" />
      <p className="text-5xl font-semibold tracking-[-0.03em]">VYAS</p>
      <p className="text-sm uppercase tracking-[0.2em] text-muted-foreground">A Knowledge Navigator</p>
    </div>
  )
}

/** Once per tab: the cover splits at the spine and opens like a book, revealing the app. */
export default function BookIntro() {
  const [show, setShow] = useState(() => {
    try {
      return !sessionStorage.getItem(KEY) && !matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (!show) return
    sessionStorage.setItem(KEY, '1')
    const t = window.setTimeout(() => setShow(false), 2000)
    return () => window.clearTimeout(t)
  }, [show])

  if (!show) return null
  const half = 'absolute top-0 h-dvh w-1/2 overflow-hidden border-border bg-background'
  const motion = '1.3s cubic-bezier(.55,.05,.25,1) .5s forwards'
  return (
    <div className="pointer-events-none fixed inset-0 z-[100] [perspective:1800px]" aria-hidden>
      <div className={`${half} left-0 origin-left border-r`} style={{ animation: `open-left ${motion}` }}>
        <Cover />
      </div>
      <div className={`${half} right-0 origin-right border-l`} style={{ animation: `open-right ${motion}` }}>
        <div className="-ml-[50vw]">
          <Cover />
        </div>
      </div>
    </div>
  )
}
