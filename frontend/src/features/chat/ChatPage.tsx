import { ArrowDown, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../../components/ui/sheet'
import type { ChatState } from '../../hooks/useChat'
import type { DocumentsState } from '../../hooks/useDocuments'
import DocumentsPanel from '../documents/DocumentsPanel'
import MessageView from './MessageView'
import PassageList from './PassageList'

export default function ChatPage({ chat, docs }: { chat: ChatState; docs: DocumentsState }) {
  const { messages, isLoading, send, stop, vote } = chat
  const [input, setInput] = useState('')
  const [picked, setPicked] = useState<{ id: string; index: number } | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [showJump, setShowJump] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)

  // The reader follows the newest sourced answer until the user picks another.
  const latest = [...messages].reverse().find((m) => m.role === 'assistant')
  const shown = messages.find((m) => m.id === picked?.id) ?? latest
  const sources = shown?.sources ?? []
  const focus = picked && picked.id === shown?.id ? picked.index : -1
  const question = shown && messages[messages.indexOf(shown) - 1]?.content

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

  useEffect(() => {
    if (focus >= 0) document.getElementById(`passage-${focus}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [picked, focus])

  const ask = () => {
    const query = input.trim()
    if (!query || isLoading) return
    setInput('')
    setPicked(null)
    nearBottom.current = true
    send(query)
  }

  const showPassage = (id: string, index: number) => {
    setPicked({ id, index })
    if (!window.matchMedia('(min-width: 1024px)').matches) setMobileOpen(true)
  }

  return (
    <main className="grid min-h-0 flex-1 lg:grid-cols-[5fr_7fr]">
      <section className="flex min-h-0 flex-col lg:border-r" aria-label="Conversation">
        <div ref={viewport} onScroll={onScroll} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-6 md:px-8" aria-live="polite" aria-busy={isLoading}>
          {messages.length === 0 ? (
            <div className="space-y-2">
              <h1 className="text-balance text-3xl font-bold">Ask your documents</h1>
              <p className="max-w-[55ch] text-muted-foreground">
                Answers come only from what you upload. The passages used appear with each answer so you can check them.
              </p>
              {docs.loaded && docs.documents.length === 0 && (
                <div className="pt-4 lg:hidden">
                  <DocumentsPanel {...docs} />
                </div>
              )}
            </div>
          ) : (
            messages.map((m) => (
              <MessageView
                key={m.id}
                message={m}
                selected={m.id === shown?.id}
                onShowPassage={(i) => showPassage(m.id, i)}
                onVote={(value) => vote(m, value)}
              />
            ))
          )}
        </div>

        <div className="relative px-5 pb-5 md:px-8">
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
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question about your documents…"
              aria-label="Your question"
              className="min-w-0 flex-1 rounded-lg border-2 border-foreground bg-background px-4 py-3 placeholder:text-muted-foreground"
            />
            {isLoading ? (
              <Button type="button" variant="outline" className="h-auto px-5" onClick={stop}>
                <Square /> Stop
              </Button>
            ) : (
              <Button type="submit" className="h-auto px-6" disabled={!input.trim()}>
                Send
              </Button>
            )}
          </form>
        </div>
      </section>

      <section className="hidden min-h-0 overflow-y-auto bg-reader px-10 py-6 lg:block" aria-label="Sources">
        {sources.length > 0 ? (
          <>
            <h2 className="mb-1 text-xl font-bold">Check it against the source</h2>
            <p className="mb-4 text-muted-foreground">Excerpts used to answer “{question}”</p>
            <PassageList sources={sources} focus={focus} idPrefix="passage" />
          </>
        ) : docs.loaded && docs.documents.length === 0 ? (
          <div className="max-w-md">
            <h2 className="mb-4 text-xl font-bold">Add your first document</h2>
            <DocumentsPanel {...docs} />
          </div>
        ) : (
          <div className="max-w-[55ch]">
            <h2 className="mb-1 text-xl font-bold">
              {shown && !shown.streaming ? 'No passages for this answer' : 'Passages appear here'}
            </h2>
            <p className="text-muted-foreground">
              {shown && !shown.streaming
                ? 'Nothing from your documents was used, so there is nothing to check.'
                : 'Each one is marked in its own colour, matching the labels under the answer.'}
            </p>
          </div>
        )}
      </section>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto bg-reader p-5">
          <SheetHeader className="p-0">
            <SheetTitle>Check it against the source</SheetTitle>
            <SheetDescription>Excerpts used to answer “{question}”</SheetDescription>
          </SheetHeader>
          <PassageList sources={sources} focus={focus} idPrefix="passage-mobile" />
        </SheetContent>
      </Sheet>
    </main>
  )
}
