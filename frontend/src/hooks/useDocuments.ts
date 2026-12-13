import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { API_URL, getJson, type Doc, type SystemStats } from '../lib/api'

export function useDocuments() {
  const [documents, setDocuments] = useState<Doc[]>([])
  const [stats, setStats] = useState<SystemStats | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const pollTimers = useRef<Record<string, number>>({})

  const refresh = useCallback(async () => {
    try {
      const [data, nextStats] = await Promise.all([
        getJson<Doc[]>('/documents'),
        getJson<SystemStats>('/stats'),
      ])
      setStats(nextStats)
      setDocuments((prev) => {
        // Preserve in-flight progress for documents still processing.
        const byId = new Map(prev.map((d) => [d.id, d]))
        return data.map((d) => {
          if (d.status !== 'processing') return d
          const old = byId.get(d.id)
          return old?.status === 'processing'
            ? { ...d, progress: old.progress, stage: old.stage }
            : { ...d, progress: d.progress ?? 10, stage: d.stage ?? 'Processing…' }
        })
      })
      setLoaded(true)
    } catch (err) {
      console.error('Failed to fetch documents:', err)
    }
  }, [])

  const stopPolling = useCallback(
    (docId: string) => {
      clearInterval(pollTimers.current[docId])
      delete pollTimers.current[docId]
      refresh()
    },
    [refresh],
  )

  const poll = useCallback(
    (docId: string) => {
      clearInterval(pollTimers.current[docId])
      pollTimers.current[docId] = window.setInterval(async () => {
        try {
          const status = await getJson<Partial<Doc>>(`/documents/${docId}/status`)
          setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, ...status } : d)))
          if (status.status !== 'processing') stopPolling(docId)
        } catch (err) {
          console.error('Poll error:', err)
        }
      }, 2000)
      // Safety timeout: stop polling after 3 minutes.
      window.setTimeout(() => pollTimers.current[docId] && stopPolling(docId), 180000)
    },
    [stopPolling],
  )

  useEffect(() => {
    refresh()
    const timers = pollTimers.current
    return () => Object.values(timers).forEach(clearInterval)
  }, [refresh])

  const upload = async (file: File): Promise<boolean> => {
    setIsUploading(true)
    const body = new FormData()
    body.append('file', file)
    try {
      const res = await fetch(`${API_URL}/documents/upload`, { method: 'POST', body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Upload failed')
      setDocuments((prev) => [
        { ...data, chunk_count: 0, progress: 10, stage: 'Queued for text extraction' },
        ...prev,
      ])
      poll(data.id)
      return true
    } catch (err) {
      toast.error(`Could not upload ${file.name}. ${(err as Error).message}`)
      return false
    } finally {
      setIsUploading(false)
    }
  }

  const remove = async (doc: Doc) => {
    if (!window.confirm(`Delete ${doc.filename}? Answers will no longer use it.`)) return
    try {
      const res = await fetch(`${API_URL}/documents/${doc.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`status ${res.status}`)
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
      refresh()
    } catch {
      toast.error(`Could not delete ${doc.filename}. Try again.`)
    }
  }

  return { documents, stats, loaded, isUploading, upload, remove }
}

export type DocumentsState = ReturnType<typeof useDocuments>
