import { FileText, Moon, Sun } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Button } from '../components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '../components/ui/sheet'
import ChatPage from '../features/chat/ChatPage'
import DocumentsPanel from '../features/documents/DocumentsPanel'
import { useChat } from '../hooks/useChat'
import { useDocuments } from '../hooks/useDocuments'
import { useTheme } from '../hooks/useTheme'

// Lazy so the charting library only loads on /dashboard.
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'))

const tab = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-2 py-1.5 font-bold sm:px-3 ${isActive ? 'bg-foreground text-background' : 'hover:bg-muted'}`

export default function App() {
  const { theme, setTheme } = useTheme()
  const docs = useDocuments()
  // Held here so the conversation survives a visit to the dashboard.
  const chat = useChat()

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b-[3px] border-foreground px-4 md:gap-x-6 py-3 md:px-8">
        <p className="text-2xl font-bold">
          <mark className="ink-0">VYAS</mark>
        </p>
        <p className="hidden md:block">A Knowledge Navigator</p>
        <nav className="flex gap-1" aria-label="Main">
          <NavLink to="/" end className={tab}>
            Chat
          </NavLink>
          <NavLink to="/dashboard" className={tab}>
            Dashboard
          </NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" aria-label="Documents">
                <FileText /> <span className="hidden sm:inline">Documents</span>
                {docs.loaded && <span className="hidden tabular-nums sm:inline">({docs.documents.length})</span>}
              </Button>
            </SheetTrigger>
            <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-md">
              <SheetHeader className="p-0">
                <SheetTitle>Documents</SheetTitle>
                <SheetDescription>VYAS answers only from these files.</SheetDescription>
              </SheetHeader>
              <DocumentsPanel {...docs} />
            </SheetContent>
          </Sheet>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          >
            {theme === 'light' ? <Moon /> : <Sun />}
          </Button>
        </div>
      </header>
      <Suspense fallback={<p className="p-8 text-muted-foreground">Loading…</p>}>
        <Routes>
          <Route path="/" element={<ChatPage chat={chat} docs={docs} />} />
          <Route path="/dashboard" element={<DashboardPage />} />
        </Routes>
      </Suspense>
      <Toaster theme={theme} position="bottom-right" />
    </div>
  )
}
