import { AlertCircle, FileText, Loader2, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { DocumentsState } from '../../hooks/useDocuments'

const ALLOWED = ['.pdf', '.docx', '.txt', '.md']

/** The document library: upload, drop, progress, delete. `compact` shows icons only (collapsed sidebar). */
export default function DocumentsPanel({ documents, stats, loaded, isUploading, upload, remove, compact = false }: DocumentsState & { compact?: boolean }) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const send = (file: File | undefined) => {
    if (!file) return
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (ALLOWED.includes(ext)) upload(file)
    else toast.error(`${file.name} is not supported. Choose ${ALLOWED.join(', ')}.`)
  }

  const uploadButton = (
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      disabled={isUploading}
      className="press group grid size-8 shrink-0 place-items-center rounded-lg border text-muted-foreground hover:border-foreground hover:bg-foreground hover:text-background disabled:opacity-60"
      aria-label={isUploading ? 'Uploading document' : 'Upload document'}
      title="Upload PDF, DOCX, TXT or MD"
    >
      {isUploading ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4 transition-transform duration-300 group-hover:rotate-90" />}
    </button>
  )

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col gap-2 rounded-xl transition-[background-color,box-shadow] duration-200 ${dragging ? 'bg-tint ring-2 ring-foreground/20' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        send(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={ALLOWED.join(',')}
        onChange={(e) => {
          send(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <div className={`flex items-center gap-2 px-2 ${compact ? 'justify-center' : 'justify-between'}`}>
        {!compact && (
          <h2 className="whitespace-nowrap text-xs font-medium text-muted-foreground">
            Documents <span className="tabular-nums">{loaded ? `· ${documents.length}` : ''}</span>
          </h2>
        )}
        {uploadButton}
      </div>

      <ol className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden">
        {!loaded &&
          [0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2">
              <div className="size-4 shimmer" />
              {!compact && <div className="h-3.5 flex-1 shimmer" />}
            </li>
          ))}
        {loaded && documents.length === 0 && !compact && (
          <li className="mx-2 rounded-xl border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            Drop a PDF, DOCX, TXT or MD file here, or press +.
          </li>
        )}
        {documents.map((doc, i) => {
          const busy = doc.status === 'processing'
          const failed = doc.status === 'failed'
          const Icon = busy ? Loader2 : failed ? AlertCircle : FileText
          return (
            <li
              key={doc.id}
              className={`enter group relative rounded-lg px-3 py-2 transition-colors hover:bg-accent ${compact ? 'flex justify-center' : ''}`}
              style={{ '--i': i } as React.CSSProperties}
              title={compact ? doc.filename : undefined}
            >
              <div className="flex items-center gap-3">
                <Icon className={`size-[18px] shrink-0 ${busy ? 'animate-spin text-muted-foreground' : failed ? 'text-bad' : 'text-muted-foreground'}`} aria-hidden />
                {!compact && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" title={doc.filename}>
                      {doc.filename}
                    </span>
                    {!busy && !failed ? (
                      <span className="rounded-md border px-1.5 text-xs tabular-nums text-muted-foreground transition-opacity group-hover:opacity-0" title={`${doc.chunk_count} passages`}>
                        {doc.chunk_count}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => remove(doc)}
                      className="press absolute right-2 grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 hover:bg-bad/10 hover:text-bad focus:opacity-100 group-hover:opacity-100"
                      aria-label={`Delete ${doc.filename}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </>
                )}
              </div>
              {!compact && busy && (
                <div className="mt-1.5 pl-[30px]">
                  <p className="text-xs text-muted-foreground">
                    {doc.stage ?? 'Processing…'} · <span className="tabular-nums">{Math.round(doc.progress ?? 0)}%</span>
                  </p>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(doc.progress ?? 0)} aria-label={`Processing ${doc.filename}`}>
                    <div className="h-full rounded-full bg-foreground transition-[width] duration-500 ease-out" style={{ width: `${doc.progress ?? 0}%` }} />
                  </div>
                </div>
              )}
              {!compact && failed && <p className="mt-1 pl-[30px] text-xs text-bad">Failed. {doc.error}</p>}
            </li>
          )
        })}
      </ol>
      {stats && !compact && <p className="px-2 text-xs tabular-nums text-muted-foreground">{stats.chunks} passages indexed</p>}
    </div>
  )
}
