import { LayoutDashboard, MessageSquare, Moon, Sun } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import DocumentsPanel from '../features/documents/DocumentsPanel'
import type { DocumentsState } from '../hooks/useDocuments'
import type { Theme } from '../hooks/useTheme'

const link = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-tint text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
  }`

interface Props {
  docs: DocumentsState
  theme: Theme
  onTheme: () => void
  onNavigate?: () => void
}

export default function Sidebar({ docs, theme, onTheme, onNavigate }: Props) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-6 px-4 py-5">
      <div>
        <p className="text-xl font-semibold tracking-[-0.03em]">VYAS</p>
        <p className="text-xs text-muted-foreground">A Knowledge Navigator</p>
      </div>
      <nav className="flex flex-col gap-0.5" aria-label="Main">
        <NavLink to="/" end className={link} onClick={onNavigate}>
          <MessageSquare className="h-4 w-4" aria-hidden /> Chat
        </NavLink>
        <NavLink to="/dashboard" className={link} onClick={onNavigate}>
          <LayoutDashboard className="h-4 w-4" aria-hidden /> Dashboard
        </NavLink>
      </nav>
      <section className="flex min-h-0 flex-1 flex-col" aria-label="Documents">
        <DocumentsPanel {...docs} />
      </section>
      <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
        <span>Local models only</span>
        <button
          type="button"
          onClick={onTheme}
          className="rounded-md p-1.5 hover:bg-accent hover:text-foreground"
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        >
          {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>
      </div>
    </div>
  )
}
