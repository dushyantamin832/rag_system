import { ArrowDown, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/button'
import type { ChatState } from '../../hooks/useChat'
import type { DocumentsState } from '../../hooks/useDocuments'
import DocumentsPanel from '../documents/DocumentsPanel'
import MessageView from './MessageView'

export default function ChatPage({ chat, docs }: { chat: ChatState; docs: DocumentsState }) {
  const { messages, isLoading, draft, setDraft, send, stop, vote } = chat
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

  const ask = () => {
    const query = draft.trim()
    if (!query || isLoading) return
    setDraft('')
    nearBottom.current = true
    send(query)
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col" aria-label="Conversation">
      <div ref={viewport} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite" aria-busy={isLoading}>
        <div className="mx-auto max-w-3xl space-y-4 px-5 py-6">
          {messages.length === 0 ? (
            <div className="space-y-2">
              <h1 className="text-balance text-3xl font-bold">Ask your documents</h1>
              <p className="max-w-[55ch] text-muted-foreground">Answers come only from what you upload.</p>
              {docs.loaded && docs.documents.length === 0 && (
                <div className="max-w-md pt-4">
                  <DocumentsPanel {...docs} />
                </div>
              )}
            </div>
          ) : (
            messages.map((m) => <MessageView key={m.id} message={m} onVote={(value) => vote(m, value)} />)
          )}
        </div>
      </div>

      <div className="relative mx-auto w-full max-w-3xl px-5 pb-5">
        {showJump && messages.length > 0 && (
          <Button variant="outline" size="sm" className="absolute -top-10 left-1/2 -translate-x-1/2 bg-background" onClick={() => scrollToBottom()}>
            <ArrowDown /> Latest
          </Button>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask your documents…"
            aria-label="Your question"
            className="min-w-0 flex-1 rounded-lg border-2 border-foreground bg-background px-4 py-3 placeholder:text-muted-foreground"
          />
          {isLoading ? (
            <Button type="button" variant="outline" className="h-auto px-5" onClick={stop}>
              <Square /> Stop
            </Button>
          ) : (
            <Button type="submit" className="h-auto px-6" disabled={!draft.trim()}>
              Send
            </Button>
          )}
        </form>
      </div>
    </main>
  )
}
