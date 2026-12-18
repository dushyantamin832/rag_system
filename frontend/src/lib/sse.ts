import type { Source } from './api'

export interface SseMessage {
  /** `replace`: the server's safety check rewrote the answer; show this text instead. */
  type: 'sources' | 'content' | 'replace' | 'done' | 'error'
  sources?: Source[]
  content?: string
  accuracy_pct?: number | null
  request_id?: string
}

/** Yields each JSON `data:` event; ignores `[DONE]` and malformed chunks. */
export async function* readSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseMessage> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    for (const evt of events) {
      const line = evt.split('\n').find((l) => l.startsWith('data:'))
      const payload = line?.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        yield JSON.parse(payload) as SseMessage
      } catch {
        console.warn('Skipping malformed SSE chunk')
      }
    }
  }
}
