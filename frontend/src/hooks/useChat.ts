import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { postJson, type Message } from '../lib/api'
import { readSse } from '../lib/sse'

export interface Conversation {
  id: string
  /** The first question, until the user renames it. */
  title: string
  sessionId: string
  messages: Message[]
  updatedAt: number
}

const STORE = 'vyas-chats'
const KEEP = 50 // shortcut: oldest chats beyond this are dropped from this browser, add server storage if users need more

const blank = (): Conversation => {
  const id = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  return { id, title: '', sessionId: `session_${id}`, messages: [], updatedAt: Date.now() }
}

/** Saved chats from this browser. An answer cut off by a reload is marked as failed, not left spinning. */
function loadChats(): Conversation[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '[]') as Conversation[]
    return saved.map((c) => ({
      ...c,
      messages: c.messages.map((m) => (m.streaming ? { ...m, streaming: false, failed: !m.content } : m)),
    }))
  } catch {
    return []
  }
}

export function useChat() {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const saved = loadChats()
    return saved.length ? saved : [blank()]
  })
  const [activeId, setActiveId] = useState(() => conversations[0].id)
  const [isLoading, setIsLoading] = useState(false)
  // Held here, not in the chat page, so unsent text survives a visit to the dashboard.
  const [draft, setDraft] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const streamingIn = useRef<string | null>(null)

  const active = conversations.find((c) => c.id === activeId) ?? conversations[0]
  const messages = active.messages

  useEffect(() => {
    const kept = conversations.filter((c) => c.messages.length).slice(0, KEEP)
    try {
      localStorage.setItem(STORE, JSON.stringify(kept))
    } catch {
      // Storage full or blocked: chats still work, they just won't survive a reload.
    }
  }, [conversations])

  /** Change one message, wherever its conversation is (answers keep streaming after you switch chats). */
  const patch = (id: string, change: Partial<Message> | ((m: Message) => Partial<Message>)) =>
    setConversations((prev) =>
      prev.map((c) =>
        c.messages.some((m) => m.id === id)
          ? { ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, ...(typeof change === 'function' ? change(m) : change) } : m)) }
          : c,
      ),
    )

  const send = async (query: string) => {
    if (isLoading) return
    const id = `msg_${Date.now()}_response`
    const chat = active
    setConversations((prev) =>
      [
        ...prev.map((c) =>
          c.id === chat.id
            ? {
                ...c,
                title: c.title || query.replace(/\s+/g, ' ').slice(0, 80),
                updatedAt: Date.now(),
                messages: [...c.messages, { id: `msg_${Date.now()}`, role: 'user' as const, content: query }, { id, role: 'assistant' as const, content: '', streaming: true }],
              }
            : c,
        ),
      ].sort((a, b) => b.updatedAt - a.updatedAt),
    )
    setIsLoading(true)
    streamingIn.current = chat.id
    const body = { query, session_id: chat.sessionId, top_k: 3 }

    const blocking = async () => {
      const res = await postJson('/chat', body, abortRef.current?.signal)
      if (!res.ok) throw new Error('Failed to get response')
      const data = await res.json()
      patch(id, {
        content: data.answer,
        streaming: false,
        accuracy_pct: data.accuracy_pct,
        request_id: data.request_id,
      })
    }

    try {
      abortRef.current = new AbortController()
      const res = await postJson('/chat/stream', body, abortRef.current.signal)
      if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
        throw new Error('stream-unavailable')
      }
      let gotAny = false
      for await (const msg of readSse(res.body)) {
        if (msg.type === 'sources') {
          gotAny = true // passages are reviewed on the dashboard, not here
          patch(id, { phase: 'write' })
        } else if (msg.type === 'content') {
          gotAny = true
          patch(id, (m) => ({ content: m.content + (msg.content ?? '') }))
        } else if (msg.type === 'replace') {
          gotAny = true
          patch(id, { content: msg.content ?? '' })
        } else if (msg.type === 'error') {
          gotAny = true
          patch(id, { failed: true })
        } else if (msg.type === 'done' && msg.request_id) {
          patch(id, { accuracy_pct: msg.accuracy_pct, request_id: msg.request_id })
        }
      }
      if (gotAny) patch(id, { streaming: false })
      else await blocking()
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        patch(id, { streaming: false })
        return
      }
      console.warn('SSE failed, falling back to blocking /chat:', err)
      try {
        abortRef.current = new AbortController()
        await blocking()
      } catch (fallbackErr) {
        if ((fallbackErr as Error).name === 'AbortError') patch(id, { streaming: false })
        else patch(id, { streaming: false, failed: true })
      }
    } finally {
      setIsLoading(false)
      abortRef.current = null
      streamingIn.current = null
    }
  }

  /** Voting the same way twice clears the vote. */
  const vote = async (message: Message, value: 'up' | 'down') => {
    const next = message.vote === value ? null : value
    const res = await postJson('/metrics/feedback', {
      request_id: message.request_id,
      vote: next ?? 'clear',
    }).catch(() => null)
    if (res?.ok) patch(message.id, { vote: next })
    else toast.error('Could not save your vote. Try again.')
  }

  /** Open an empty chat. An answer still streaming keeps writing into its own chat. */
  const newChat = () => {
    if (!active.messages.length) return
    const next = blank()
    setConversations((prev) => [next, ...prev])
    setActiveId(next.id)
  }

  const rename = (id: string, title: string) => {
    const clean = title.replace(/\s+/g, ' ').trim()
    if (clean) setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: clean.slice(0, 80) } : c)))
  }

  /** Delete a chat and return it, so the caller can offer Undo. */
  const remove = (id: string) => {
    const gone = conversations.find((c) => c.id === id)
    if (streamingIn.current === id) abortRef.current?.abort()
    const rest = conversations.filter((c) => c.id !== id)
    if (id === active.id) {
      const next = rest.find((c) => c.messages.length) ?? blank()
      setActiveId(next.id)
      setConversations(rest.includes(next) ? rest : [next, ...rest])
    } else {
      setConversations(rest)
    }
    return gone
  }

  const restore = (chat: Conversation) => {
    setConversations((prev) => [...prev.filter((c) => c.messages.length), chat].sort((a, b) => b.updatedAt - a.updatedAt))
    setActiveId(chat.id)
  }

  return {
    messages,
    isLoading,
    draft,
    setDraft,
    send,
    stop: () => abortRef.current?.abort(),
    vote,
    conversations,
    activeId: active.id,
    select: setActiveId,
    newChat,
    rename,
    remove,
    restore,
  }
}

export type ChatState = ReturnType<typeof useChat>
