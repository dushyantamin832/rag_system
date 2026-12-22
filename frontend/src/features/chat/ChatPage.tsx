import { ArrowDown, ArrowUp, History, Plus, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '../../components/ui/sheet'
import type { ChatState } from '../../hooks/useChat'
import type { DocumentsState } from '../../hooks/useDocuments'
import UploadDropzone from '../documents/UploadDropzone'
import ChatHistory from './ChatHistory'
import MessageView from './MessageView'

export default function ChatPage({ chat, docs }: { chat: ChatState; docs: DocumentsState }) {
  const { messages, isLoading, draft, setDraft, send, stop, vote, newChat, activeId, conversations } = chat
  const title = conversations.find((c) => c.id === activeId)?.title || 'New chat'
  const [historyOpen, setHistoryOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [showJump, setShowJump] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)

  const scrollToBottom = useCallback((smooth = true) => {
    const el = viewport.current
    el?.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  const onScroll = () => {
    const el = viewport.current
    if (!el) return
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    setShowJump(!nearBottom.current)
  }

  useEffect(() => {
    if (nearBottom.current) scrollToBottom(messages.length < 3)
  }, [messages, scrollToBottom])

  // A different chat opens at its latest answer, with the cursor ready for the next question.
  useEffect(() => {
    nearBottom.current = true
    scrollToBottom(false)
    inputRef.current?.focus()
  }, [activeId, scrollToBottom])

  const ask = () => {
    const query = draft.trim()
    if (!query || isLoading) return
    setDraft('')
    nearBottom.current = true
    send(query)
  }

  const ready = docs.documents.filter((d) => d.status !== 'processing' && d.status !== 'failed').length
  const facts = [
    { value: docs.loaded ? String(ready) : '–', label: ready === 1 ? 'document ready' : 'documents ready' },
    { value: docs.stats ? String(docs.stats.chunks) : '–', label: 'passages indexed' },
    { value: 'Local', label: 'models on this machine' },
  ]

  return (
    <main className="grid min-h-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(15/85*100%))]" aria-label="Conversation">
      <div className="flex min-h-0 flex-col">
        <header className="flex items-center justify-between gap-3 border-b px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold" title={title}>{title}</h1>
            <p className="text-xs text-muted-foreground">Answers come only from your documents.</p>
          </div>
          <div className="flex items-center gap-2">
            <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="h-10 lg:hidden" aria-label="Chat history">
                  <History />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72 p-3 pt-12">
                <SheetTitle className="sr-only">Chat history</SheetTitle>
                <SheetDescription className="sr-only">Open, rename or delete a past chat</SheetDescription>
                <ChatHistory chat={chat} onPick={() => setHistoryOpen(false)} />
              </SheetContent>
            </Sheet>
            <Button onClick={newChat} disabled={messages.length === 0} className="h-10 px-4">
              <Plus /> <span className="sr-only sm:not-sr-only">New chat</span>
            </Button>
          </div>
        </header>

        <div ref={viewport} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-busy={isLoading}>
          <div className={`mx-auto max-w-3xl px-4 py-8 sm:px-6 ${messages.length === 0 ? 'flex min-h-full flex-col justify-center' : 'space-y-6'}`}>
            {messages.length === 0 ? (
              <section className="enter rounded-2xl bg-band p-6 sm:p-8">
                <h2 className="text-balance text-3xl font-semibold tracking-tight">Ask your documents</h2>
                <p className="mt-2 max-w-[55ch] text-muted-foreground">
                  {docs.loaded && docs.documents.length === 0
                    ? 'Start by uploading a document. Every answer is built from what you upload, on models running on this machine.'
                    : 'Type a question below. Every answer is built from the passages VYAS finds in your documents.'}
                </p>
                {docs.loaded && docs.documents.length === 0 ? (
                  <div className="mt-8">
                    <UploadDropzone upload={docs.upload} isUploading={docs.isUploading} variant="large" />
                  </div>
                ) : (
                <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-foreground/10 pt-5 sm:gap-6">
                  {facts.map(({ value, label }, i) => (
                    <div key={label} className="enter" style={{ '--i': i + 1 } as React.CSSProperties}>
                      <dt className="sr-only">{label}</dt>
                      <dd className="text-2xl font-medium tabular-nums tracking-tight">{value}</dd>
                      <dd className="text-sm text-muted-foreground">{label}</dd>
                    </div>
                  ))}
                </dl>
                )}
              </section>
            ) : (
              messages.map((m) => <MessageView key={m.id} message={m} onVote={(value) => vote(m, value)} />)
            )}
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6 sm:pb-6">
          {showJump && messages.length > 0 && (
            <Button variant="outline" size="sm" className="absolute -top-11 left-1/2 -translate-x-1/2 animate-in fade-in slide-in-from-bottom-2 rounded-full bg-background shadow-sm" onClick={() => scrollToBottom()}>
              <ArrowDown /> Latest
            </Button>
          )}
          <form
            className="flex items-center gap-2 rounded-2xl border bg-card p-2 pl-4 shadow-[0_1px_3px_rgb(0_0_0/0.05)] transition-[border-color,box-shadow] duration-200 focus-within:border-foreground/40 focus-within:shadow-[0_4px_16px_rgb(0_0_0/0.06)]"
            onSubmit={(e) => {
              e.preventDefault()
              ask()
            }}
          >
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask your documents…"
              maxLength={2000}
              aria-label="Your question"
              className="min-w-0 flex-1 bg-transparent py-2 placeholder:text-muted-foreground focus:outline-none"
            />
            {isLoading ? (
              <Button type="button" variant="outline" className="h-10 rounded-xl px-4" onClick={stop}>
                <Square className="fill-current" /> Stop
              </Button>
            ) : (
              <Button type="submit" className="group h-10 rounded-xl px-4" disabled={!draft.trim()}>
                Send <ArrowUp className="transition-transform duration-200 group-hover:-translate-y-0.5" />
              </Button>
            )}
          </form>
        </div>
      </div>
      <aside className="hidden min-h-0 border-l px-3 py-5 lg:flex lg:flex-col">
        <ChatHistory chat={chat} />
      </aside>
    </main>
  )
}
