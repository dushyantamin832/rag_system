import {
  AlertCircle,
  ArrowDown,
  Bot,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Database,
  FileText,
  Loader2,
  MessageSquare,
  Moon,
  Send,
  Square,
  Sun,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { useTheme } from './hooks/useTheme'
import Dashboard from './pages/Dashboard'
import './App.css'
import '../src/styles/neumorphism.css'

// API Configuration
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// Types
interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Source[]
  timestamp: Date
  streaming?: boolean
  accuracy_pct?: number | null
  request_id?: string
}

interface Source {
  filename: string
  chunk_index: number
  score: number
  content_preview: string
}

interface Document {
  id: string
  filename: string
  upload_date: string
  status: string
  chunk_count: number
  progress?: number
  stage?: string
  error?: string | null
}

interface SystemStats {
  documents: number
  chunks: number
  storage_size: number
  upload_dir_size: number
}

function ChatView() {
  const [messages, setMessages] = useState<Message[]>([])
  const [inputMessage, setInputMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [sessionId, setSessionId] = useState('')
  const [documents, setDocuments] = useState<Document[]>([])
  const [stats, setStats] = useState<SystemStats | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<{ progress: number; stage: string } | null>(null)
  const [expandedSources, setExpandedSources] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [showSources, setShowSources] = useState<Source[] | null>(null)
  const { theme, setTheme } = useTheme()
  const [showJumpLatest, setShowJumpLatest] = useState(false)

  const viewportRef = useRef<HTMLDivElement>(null)
  const nearBottomRef = useRef(true)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const pollTimers = useRef<Record<string, number>>({})

  // Theme is shared via useTheme (localStorage-synced with dashboard)

  const fetchDocuments = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/documents`)
      if (response.ok) {
        const data = await response.json()
        setDocuments((prev) => {
          // Preserve in-flight progress info for docs still processing
          const progressById = new Map(prev.map((d) => [d.id, d]))
          return (data as Document[]).map((d) => {
            const existing = progressById.get(d.id)
            if (existing && existing.status === 'processing' && d.status === 'processing') {
              return { ...d, progress: existing.progress, stage: existing.stage }
            }
            return d.status === 'processing'
              ? { ...d, progress: d.progress ?? 10, stage: d.stage ?? 'Processing…' }
              : d
          })
        })
      }
    } catch (err) {
      console.error('Failed to fetch documents:', err)
    }
  }, [])

  const fetchStats = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/stats`)
      if (response.ok) setStats(await response.json())
    } catch (err) {
      console.error('Failed to fetch stats:', err)
    }
  }, [])

  useEffect(() => {
    setSessionId(`session_${Date.now()}`)
    fetchDocuments()
    fetchStats()
    return () => Object.values(pollTimers.current).forEach(clearInterval)
  }, [fetchDocuments, fetchStats])

  // --- Auto-scroll: viewport-constrained, respects user scroll-up ---
  const scrollToBottom = useCallback((smooth = true) => {
    const el = viewportRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  const handleViewportScroll = () => {
    const el = viewportRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    nearBottomRef.current = distance < 120
    setShowJumpLatest(distance >= 120 && messages.length > 0)
  }

  useEffect(() => {
    if (nearBottomRef.current) scrollToBottom(messages.length < 3)
  }, [messages, isLoading, scrollToBottom])

  // --- Upload with automatic status polling (no manual refresh) ---
  const pollDocument = useCallback(
    (docId: string) => {
      if (pollTimers.current[docId]) clearInterval(pollTimers.current[docId])
      pollTimers.current[docId] = window.setInterval(async () => {
        try {
          const res = await fetch(`${API_URL}/documents/${docId}/status`)
          if (!res.ok) return
          const status = await res.json()
          setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, ...status } : d)))
          if (status.status === 'processing') {
            setUploadProgress({
              progress: status.progress ?? 50,
              stage: status.stage ?? 'Processing…',
            })
          } else {
            clearInterval(pollTimers.current[docId])
            delete pollTimers.current[docId]
            setUploadProgress(null)
            fetchDocuments()
            fetchStats()
          }
        } catch (e) {
          console.error('Poll error:', e)
        }
      }, 2000)
      // Safety timeout: stop polling after 3 minutes
      window.setTimeout(() => {
        if (pollTimers.current[docId]) {
          clearInterval(pollTimers.current[docId])
          delete pollTimers.current[docId]
          setUploadProgress(null)
          fetchDocuments()
          fetchStats()
        }
      }, 180000)
    },
    [fetchDocuments, fetchStats],
  )

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const allowed = ['.pdf', '.docx', '.txt', '.md']
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (allowed.includes(ext)) {
      setSelectedFile(file)
      setError(null)
    } else {
      setError(`Invalid file type. Allowed: ${allowed.join(', ')}`)
      setSelectedFile(null)
    }
  }

  const handleUpload = async () => {
    if (!selectedFile) return
    setIsUploading(true)
    setError(null)
    setUploadProgress({ progress: 5, stage: 'Uploading file…' })
    const formData = new FormData()
    formData.append('file', selectedFile)
    try {
      const response = await fetch(`${API_URL}/documents/upload`, { method: 'POST', body: formData })
      if (!response.ok) throw new Error('Upload failed')
      const data = await response.json()
      setDocuments((prev) => [
        {
          id: data.id,
          filename: data.filename,
          upload_date: data.upload_date,
          status: 'processing',
          chunk_count: 0,
          progress: 10,
          stage: 'Queued for text extraction',
        },
        ...prev,
      ])
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setUploadProgress({ progress: 12, stage: 'Extracting text…' })
      pollDocument(data.id)
    } catch (err) {
      setError('Failed to upload document. Please try again.')
      setUploadProgress(null)
      console.error('Upload error:', err)
    } finally {
      setIsUploading(false)
    }
  }

  const handleDeleteDocument = async (docId: string) => {
    try {
      const response = await fetch(`${API_URL}/documents/${docId}`, { method: 'DELETE' })
      if (response.ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== docId))
        fetchStats()
      }
    } catch (err) {
      console.error('Delete error:', err)
    }
  }

  // --- Chat with SSE streaming + blocking fallback ---
  const handleStop = () => abortRef.current?.abort()

  const handleSendMessage = async () => {
    if (!inputMessage.trim() || isLoading) return
    const query = inputMessage.trim()
    const userMessage: Message = {
      id: `msg_${Date.now()}`,
      role: 'user',
      content: query,
      timestamp: new Date(),
    }
    const assistantId = `msg_${Date.now()}_response`
    setMessages((prev) => [...prev, userMessage])
    setInputMessage('')
    setIsLoading(true)
    setError(null)
    nearBottomRef.current = true

    // Optimistic streaming placeholder inside the scroll viewport
    setMessages((prev) => [
      ...prev,
      { id: assistantId, role: 'assistant', content: '', timestamp: new Date(), streaming: true },
    ])

    const patchAssistant = (patch: Partial<Message>) =>
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)))

    const streamFailedFallback = async () => {
      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, session_id: sessionId, top_k: 3 }),
        signal: abortRef.current?.signal,
      })
      if (!response.ok) throw new Error('Failed to get response')
      const data = await response.json()
      patchAssistant({ content: data.answer, sources: data.sources, streaming: false, accuracy_pct: data.accuracy_pct ?? null, request_id: data.request_id })
    }

    try {
      abortRef.current = new AbortController()
      const response = await fetch(`${API_URL}/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ query, session_id: sessionId, top_k: 3 }),
        signal: abortRef.current.signal,
      })
      const contentType = response.headers.get('content-type') ?? ''
      if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
        throw new Error('stream-unavailable')
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let gotAny = false
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''
        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data:'))
          if (!line) continue
          const payload = line.slice(5).trim()
          if (payload === '[DONE]') continue
          try {
            const msg = JSON.parse(payload)
            if (msg.type === 'sources') {
              gotAny = true
              patchAssistant({ sources: msg.sources })
            } else if (msg.type === 'content') {
              gotAny = true
              const delta = msg.content ?? msg.delta ?? ''
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
              )
            } else if (msg.type === 'done') {
              patchAssistant({ streaming: false, accuracy_pct: msg.accuracy_pct ?? null, request_id: msg.request_id })
            } else if (msg.type === 'error') {
              throw new Error(msg.content || 'Stream error')
            }
          } catch (e) {
            if ((e as Error).message !== 'stream-unavailable') {
              // ignore single malformed chunk
              console.warn('Skipping malformed SSE chunk')
            } else throw e
          }
        }
      }
      if (!gotAny) await streamFailedFallback()
      else patchAssistant({ streaming: false })
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        patchAssistant({ streaming: false })
      } else {
        console.warn('SSE failed, falling back to blocking /chat:', err)
        try {
          abortRef.current = new AbortController()
          await streamFailedFallback()
        } catch (fallbackErr) {
          if ((fallbackErr as Error).name !== 'AbortError') {
            setError('Failed to get response. Please make sure the backend is running.')
            setMessages((prev) => prev.filter((m) => m.id !== assistantId))
            console.error('Chat error:', fallbackErr)
          } else patchAssistant({ streaming: false })
        }
      }
    } finally {
      setIsLoading(false)
      abortRef.current = null
    }
  }

  const toggleSources = (messageId: string) => {
    setExpandedSources((prev) => {
      const next = new Set(prev)
      if (next.has(messageId)) next.delete(messageId)
      else next.add(messageId)
      return next
    })
  }

  const formatFileSize = (bytes: number) => {
    if (!bytes) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  const formatDate = (dateString: string) => {
    try {
      return new Date(dateString).toLocaleString()
    } catch {
      return dateString
    }
  }

  const statusBadge = (doc: Document) => {
    if (doc.status === 'processing')
      return (
        <span className="neu-badge neu-badge-processing">
          <Loader2 className="w-3 h-3 animate-spin" /> Processing{doc.progress ? ` ${doc.progress}%` : ''}
        </span>
      )
    if (doc.status === 'failed')
      return (
        <span className="neu-badge neu-badge-failed">
          <AlertCircle className="w-3 h-3" /> Failed
        </span>
      )
    return (
      <span className="neu-badge neu-badge-ready">
        <CheckCircle className="w-3 h-3" /> Ready
      </span>
    )
  }

  return (
    <div className="neu-root min-h-screen p-4 md:p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <header className="neu-raised p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight flex items-center gap-3">
              <span className="neu-avatar w-12 h-12 rounded-2xl flex items-center justify-center bg-gradient-to-br from-indigo-500 to-violet-600">
                <Bot className="w-6 h-6 text-white" />
              </span>
              VYAS
            </h1>
            <p className="mt-2 text-sm md:text-base opacity-80 font-medium">
              A Knowledge Navigator
            </p>
          </div>
          <div className="flex items-center gap-2">
          <Link
            to="/dashboard"
            className="neu-btn px-4 py-2.5 flex items-center gap-2 text-sm"
          >
            <Database className="w-4 h-4" />
            Dashboard
          </Link>
          <button
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-pressed={theme === 'dark'}
            aria-label="Toggle dark mode"
            className="neu-btn px-4 py-2.5 flex items-center gap-2 text-sm"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
          </div>
        </header>

        {/* Stats */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6" aria-label="System statistics">
          {[
            { icon: Database, label: 'Documents', value: String(stats?.documents ?? 0), tint: 'from-blue-500 to-indigo-500' },
            { icon: FileText, label: 'Chunks', value: String(stats?.chunks ?? 0), tint: 'from-emerald-500 to-teal-500' },
            { icon: MessageSquare, label: 'Messages', value: String(messages.length), tint: 'from-violet-500 to-purple-500' },
            { icon: CheckCircle, label: 'Storage', value: formatFileSize(stats?.storage_size || 0), tint: 'from-amber-500 to-orange-500' },
          ].map((s) => (
            <div key={s.label} className="neu-raised p-4 flex items-center gap-3">
              <div className={`neu-avatar w-11 h-11 rounded-xl flex items-center justify-center bg-gradient-to-br ${s.tint}`}>
                <s.icon className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide opacity-70">{s.label}</p>
                <p className="text-2xl font-extrabold truncate">{s.value}</p>
              </div>
            </div>
          ))}
        </section>

        {error && (
          <div className="neu-raised p-4 mb-4 flex items-center gap-2 text-sm font-semibold" role="alert" style={{ color: 'var(--neu-danger)' }}>
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Chat — fixed-height, internally scrolling viewport (bug fix) */}
          <section className="neu-raised lg:col-span-2 p-4 md:p-5 flex flex-col h-[calc(100dvh-320px)] min-h-[520px] max-h-[780px] min-h-0 overflow-hidden" aria-label="Chat with documents">
            <div className="flex items-center justify-between pb-3 mb-3 border-b" style={{ borderColor: 'var(--neu-shadow-dark)' }}>
              <h2 className="flex items-center gap-2 font-bold text-lg">
                <MessageSquare className="w-5 h-5" /> Chat with Documents
              </h2>
              {isLoading && (
                <button onClick={handleStop} className="neu-btn px-3 py-1.5 text-xs flex items-center gap-1.5">
                  <Square className="w-3 h-3" /> Stop
                </button>
              )}
            </div>

            {/* Viewport: the ONLY scroller. min-h-0 keeps flex from growing the card. */}
            <div
              ref={viewportRef}
              onScroll={handleViewportScroll}
              className="neu-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-2xl p-3 md:p-4 neu-pressed"
              style={{ borderRadius: '1rem' }}
              aria-live="polite"
            >
              {messages.length === 0 ? (
                <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center opacity-70">
                  <span className="neu-avatar w-20 h-20 rounded-3xl flex items-center justify-center mb-4">
                    <Bot className="w-10 h-10" />
                  </span>
                  <p className="text-lg font-bold">Start a conversation</p>
                  <p className="text-sm">Ask questions about your uploaded documents</p>
                </div>
              ) : (
                <div className="space-y-4 pb-2">
                  {messages.map((message) => (
                    <div key={message.id} className={`flex gap-3 ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
                      <div
                        className={`neu-avatar w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          message.role === 'user' ? 'bg-gradient-to-br from-blue-500 to-indigo-600' : 'bg-gradient-to-br from-violet-500 to-purple-600'
                        }`}
                      >
                        {message.role === 'user' ? <User className="w-4 h-4 text-white" /> : <Bot className="w-4 h-4 text-white" />}
                      </div>
                      <div className={`min-w-0 max-w-[85%] ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
                        <div className={`p-3 text-sm leading-relaxed ${message.role === 'user' ? 'neu-bubble-user' : 'neu-bubble-assistant'}`}>
                          {message.content ? (
                            <p className="whitespace-pre-wrap break-words">{message.content}</p>
                          ) : (
                            <span className="flex items-center gap-2 opacity-70">
                              <Loader2 className="w-4 h-4 animate-spin" /> Thinking…
                            </span>
                          )}
                        </div>
                        {message.sources && message.sources.length > 0 && (
                          <div className="mt-2">
                            <span className="flex items-center gap-2 flex-wrap">
                              <button
                                onClick={() => toggleSources(message.id)}
                                className="flex items-center gap-1 text-xs font-semibold opacity-70 hover:opacity-100"
                                aria-expanded={expandedSources.has(message.id)}
                              >
                                {expandedSources.has(message.id) ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                {message.sources.length} sources
                              </button>
                              {message.accuracy_pct != null && (
                                <span className="neu-badge" title="Blended accuracy: faithfulness-weighted groundedness score">
                                  {message.accuracy_pct.toFixed(0)}% accurate
                                </span>
                              )}
                            </span>
                            {expandedSources.has(message.id) && (
                              <div className="mt-2 space-y-2">
                                {message.sources.map((source, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => setShowSources([source])}
                                    className="neu-flat w-full text-left p-2.5 text-xs hover:opacity-90"
                                  >
                                    <span className="flex items-center justify-between gap-2">
                                      <span className="font-bold truncate">{source.filename}</span>
                                      <span className="neu-badge shrink-0">{(source.score * 100).toFixed(0)}%</span>
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {showJumpLatest && (
              <button
                onClick={() => scrollToBottom()}
                className="neu-btn mx-auto -mt-10 mb-2 px-3 py-1.5 text-xs flex items-center gap-1 z-10"
              >
                <ArrowDown className="w-3 h-3" /> Latest
              </button>
            )}

            <div className="pt-3 mt-1">
              <div className="flex gap-2">
                <input
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendMessage()}
                  placeholder="Ask a question about your documents…"
                  disabled={isLoading}
                  className="neu-input flex-1 min-w-0 px-4 py-3 text-sm"
                  aria-label="Chat message"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!inputMessage.trim() || isLoading}
                  className="neu-btn neu-btn-primary px-5 py-3 flex items-center justify-center"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

          {/* Sidebar */}
          <aside className="space-y-6 min-w-0">
            <section className="neu-raised p-5" aria-label="Upload document">
              <h2 className="flex items-center gap-2 text-lg font-bold mb-4">
                <Upload className="w-5 h-5" /> Upload Document
              </h2>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                accept=".pdf,.docx,.txt,.md"
                className="hidden"
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="neu-pressed p-6 text-center cursor-pointer hover:opacity-90 transition-opacity"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
                aria-label="Select file to upload"
              >
                {selectedFile ? (
                  <div className="flex items-center justify-center gap-2 text-sm font-bold">
                    <FileText className="w-5 h-5" />
                    <span className="truncate">{selectedFile.name}</span>
                  </div>
                ) : (
                  <>
                    <Upload className="w-8 h-8 mx-auto mb-2 opacity-60" />
                    <p className="text-sm font-semibold">Click to select file</p>
                    <p className="text-xs opacity-60 mt-1">PDF, DOCX, TXT, MD</p>
                  </>
                )}
              </div>

              {/* Live ingestion progress — auto-updates via polling */}
              {uploadProgress && (
                <div className="mt-4" aria-live="polite">
                  <div className="flex justify-between text-xs font-bold mb-1.5">
                    <span className="truncate">{uploadProgress.stage}</span>
                    <span>{Math.round(uploadProgress.progress)}%</span>
                  </div>
                  <div className="neu-progress-track h-3">
                    <div className="neu-progress-fill h-3" style={{ width: `${Math.min(100, Math.max(0, uploadProgress.progress))}%` }} />
                  </div>
                </div>
              )}

              <button onClick={handleUpload} disabled={!selectedFile || isUploading} className="neu-btn neu-btn-primary w-full mt-4 py-3 text-sm flex items-center justify-center gap-2">
                {isUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Uploading…
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" /> Upload
                  </>
                )}
              </button>
            </section>

            <section className="neu-raised p-5" aria-label="Documents">
              <h2 className="flex items-center gap-2 text-lg font-bold mb-4">
                <FileText className="w-5 h-5" /> Documents
              </h2>
              <div className="neu-scroll max-h-[300px] min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
                {documents.length === 0 ? (
                  <div className="text-center opacity-60 py-8">
                    <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                    <p className="text-sm font-medium">No documents yet</p>
                  </div>
                ) : (
                  documents.map((doc) => (
                    <div key={doc.id} className="neu-flat p-3 group">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 shrink-0 opacity-60" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate">{doc.filename}</p>
                            <p className="text-xs opacity-60">
                              {doc.status === 'processing'
                                ? (doc.stage ?? 'Processing…')
                                : `${doc.chunk_count} chunks • ${formatDate(doc.upload_date)}`}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteDocument(doc.id)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg font-bold"
                          style={{ color: 'var(--neu-danger)' }}
                          aria-label={`Delete ${doc.filename}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        {statusBadge(doc)}
                        {doc.status === 'processing' && doc.progress != null && (
                          <div className="neu-progress-track h-2 flex-1">
                            <div className="neu-progress-fill h-2" style={{ width: `${Math.min(100, doc.progress)}%` }} />
                          </div>
                        )}
                      </div>
                      {doc.status === 'failed' && doc.error && (
                        <p className="mt-1.5 text-xs font-medium" style={{ color: 'var(--neu-danger)' }}>
                          {doc.error}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>

      {/* Source dialog — neumorphic modal */}
      {showSources && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Source content">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowSources(null)} />
          <div className="neu-raised relative max-w-2xl w-full max-h-[80vh] overflow-y-auto neu-scroll p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="font-extrabold text-lg">Source Content</h3>
                <p className="text-sm opacity-70">Relevant content from your documents</p>
              </div>
              <button onClick={() => setShowSources(null)} className="neu-btn p-2" aria-label="Close sources">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              {showSources.map((source, idx) => (
                <div key={idx} className="neu-pressed p-4">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-bold text-sm truncate">{source.filename}</span>
                    <span className="neu-badge shrink-0">Relevance: {(source.score * 100).toFixed(0)}%</span>
                  </div>
                  <p className="text-sm leading-relaxed break-words">{source.content_preview}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<ChatView />} />
      <Route path="/dashboard" element={<Dashboard />} />
    </Routes>
  )
}

export default App
