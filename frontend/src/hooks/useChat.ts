import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { postJson, type Message } from '../lib/api'
import { readSse } from '../lib/sse'

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(false)
  // Held here, not in the chat page, so unsent text survives a visit to the dashboard.
  const [draft, setDraft] = useState('')
  const [sessionId] = useState(() => `session_${Date.now()}`)
  const abortRef = useRef<AbortController | null>(null)

  const patch = (id: string, change: Partial<Message> | ((m: Message) => Partial<Message>)) =>
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...(typeof change === 'function' ? change(m) : change) } : m)),
    )

  const send = async (query: string) => {
    if (isLoading) return
    const id = `msg_${Date.now()}_response`
    setMessages((prev) => [
      ...prev,
      { id: `msg_${Date.now()}`, role: 'user', content: query },
      { id, role: 'assistant', content: '', streaming: true },
    ])
    setIsLoading(true)
    const body = { query, session_id: sessionId, top_k: 3 }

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

  /** Start over: stops any answer in progress and empties the conversation (the draft stays). */
  const clear = () => {
    abortRef.current?.abort()
    setMessages([])
  }

  return { messages, isLoading, draft, setDraft, send, stop: () => abortRef.current?.abort(), vote, clear }
}

export type ChatState = ReturnType<typeof useChat>
