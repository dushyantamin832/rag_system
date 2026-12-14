export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export interface Source {
  filename: string
  chunk_index: number
  score: number
  content_preview: string
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  streaming?: boolean
  /** While streaming with no text yet: searching documents, then writing. */
  phase?: 'write'
  failed?: boolean
  accuracy_pct?: number | null
  request_id?: string
  vote?: 'up' | 'down' | null
}

export interface Doc {
  id: string
  filename: string
  upload_date: string
  status: string
  chunk_count: number
  progress?: number
  stage?: string
  error?: string | null
}

export interface SystemStats {
  documents: number
  chunks: number
  storage_size: number
  upload_dir_size: number
}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`)
  if (!res.ok) throw new Error(`${path} returned ${res.status}`)
  return res.json()
}

export const postJson = (path: string, body: unknown, signal?: AbortSignal) =>
  fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
