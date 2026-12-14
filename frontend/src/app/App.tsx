import { Menu } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '../components/ui/sheet'
import ChatPage from '../features/chat/ChatPage'
import { useChat } from '../hooks/useChat'
import { useDocuments } from '../hooks/useDocuments'
import { useTheme } from '../hooks/useTheme'
import BookIntro from './BookIntro'
import Sidebar from './Sidebar'

// Lazy so the charting library only loads on /dashboard.
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'))

export default function App() {
  const { theme, setTheme } = useTheme()
  const docs = useDocuments()
  // Held here so the conversation and any unsent text survive a visit to the dashboard.
  const chat = useChat()
  const [menuOpen, setMenuOpen] = useState(false)
  const sidebar = (onNavigate?: () => void) => (
    <Sidebar docs={docs} theme={theme} onTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')} onNavigate={onNavigate} />
  )

  return (
    <>
      <BookIntro />
      {/* 15% navigation · 70% work area · 15% right rail (each page fills its own rail). */}
      <div className="grid h-dvh grid-rows-[auto_1fr] animate-[rise_.7s_cubic-bezier(.2,.7,.2,1)_both] lg:grid-cols-[minmax(13rem,15%)_1fr] lg:grid-rows-1">
        <header className="flex items-center gap-3 border-b px-4 py-3 lg:hidden">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger className="rounded-md p-1.5 hover:bg-accent" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetDescription className="sr-only">Navigation and documents</SheetDescription>
              {sidebar(() => setMenuOpen(false))}
            </SheetContent>
          </Sheet>
          <p className="text-lg font-semibold tracking-[-0.03em]">VYAS</p>
        </header>
        <aside className="hidden min-h-0 border-r bg-reader lg:block">{sidebar()}</aside>
        <Suspense fallback={<div className="m-8 h-8 w-48 shimmer" />}>
          <Routes>
            <Route path="/" element={<ChatPage chat={chat} docs={docs} />} />
            <Route path="/dashboard" element={<DashboardPage />} />
          </Routes>
        </Suspense>
      </div>
      <Toaster theme={theme} position="bottom-right" />
    </>
  )
}
