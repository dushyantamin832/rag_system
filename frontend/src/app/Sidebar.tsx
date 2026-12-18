import { LayoutDashboard, MessageSquare, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import DocumentsPanel from '../features/documents/DocumentsPanel'
import type { DocumentsState } from '../hooks/useDocuments'
import type { Theme } from '../hooks/useTheme'

const NAV = [
  { to: '/', label: 'Chat', icon: MessageSquare },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
]

interface Props {
  docs: DocumentsState
  theme: Theme
  onTheme: () => void
  collapsed?: boolean
  onCollapse?: () => void
  onNavigate?: () => void
}

const fade = (collapsed: boolean) => `whitespace-nowrap transition-opacity duration-200 ${collapsed ? 'opacity-0' : 'opacity-100'}`

export default function Sidebar({ docs, theme, onTheme, collapsed = false, onCollapse, onNavigate }: Props) {
  const { pathname } = useLocation()
  const active = Math.max(0, NAV.findIndex((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to))))

  return (
    <div className="flex h-full min-h-0 flex-col gap-7 overflow-hidden px-3 py-5">
      <div className="flex h-9 items-center justify-between gap-2 px-2">
        <p className={`text-xl font-semibold tracking-[-0.03em] ${fade(collapsed)}`}>{collapsed ? '' : 'VYAS'}</p>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            className="press grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          </button>
        )}
      </div>

      <nav className="relative flex flex-col gap-0.5" aria-label="Main">
        {/* The highlight slides between pages instead of jumping. */}
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-10 rounded-lg bg-tint transition-transform duration-300 ease-[cubic-bezier(.3,.7,.2,1)]"
          style={{ transform: `translateY(${active * 42}px)` }}
        />
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              `press relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm ${
                isActive ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground hover:text-foreground'
              }`
            }
          >
            <Icon className="size-[18px] shrink-0" aria-hidden />
            <span className={fade(collapsed)}>{label}</span>
          </NavLink>
        ))}
      </nav>

      <section className="flex min-h-0 flex-1 flex-col" aria-label="Documents">
        <DocumentsPanel {...docs} compact={collapsed} />
      </section>

      <div className="flex items-center justify-between gap-2 border-t px-2 pt-4">
        <span className={`flex items-center gap-2 text-xs text-muted-foreground ${fade(collapsed)}`}>
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-good/60" />
            <span className="relative inline-flex size-2 rounded-full bg-good" />
          </span>
          Local models only
        </span>
        <button
          type="button"
          onClick={onTheme}
          className="press grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        >
          <span key={theme} className="animate-[spin-once_.5s_cubic-bezier(.3,.7,.2,1)]">
            {theme === 'light' ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
          </span>
        </button>
      </div>
    </div>
  )
}
