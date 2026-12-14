import { AlertCircle, Loader2, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { DocumentsState } from '../../hooks/useDocuments'

const ALLOWED = ['.pdf', '.docx', '.txt', '.md']

/** The document library as a ruled, numbered list, with drop-to-upload. */
export default function DocumentsPanel({ documents, stats, loaded, isUploading, upload, remove }: DocumentsState) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const send = (file: File | undefined) => {
    if (!file) return
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (ALLOWED.includes(ext)) upload(file)
    else toast.error(`${file.name} is not supported. Choose ${ALLOWED.join(', ')}.`)
  }

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col gap-3 rounded-md transition-colors ${dragging ? 'bg-tint' : ''}`}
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
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">Documents</h2>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{loaded ? documents.length : ''}</span>
      </div>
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
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isUploading}
        className="flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {isUploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
        {isUploading ? 'Uploading…' : 'Upload document'}
      </button>
      <p className="text-xs text-muted-foreground">PDF, DOCX, TXT or MD. Or drop a file here.</p>

      <ol className="min-h-0 flex-1 overflow-y-auto">
        {!loaded &&
          [0, 1, 2].map((i) => (
            <li key={i} className="space-y-1.5 border-t py-3">
              <div className="h-3.5 w-4/5 shimmer" />
              <div className="h-3 w-1/2 shimmer" />
            </li>
          ))}
        {loaded && documents.length === 0 && <li className="border-t py-3 text-sm text-muted-foreground">No documents yet.</li>}
        {documents.map((doc, i) => (
          <li key={doc.id} className="group relative border-t py-3 pr-7">
            <p className="flex gap-2 text-sm font-medium">
              <span className="font-mono text-xs leading-5 text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 break-words">{doc.filename}</span>
            </p>
            <div className="pl-7 text-xs text-muted-foreground">
              {doc.status === 'processing' ? (
                <>
                  <p>
                    {doc.stage ?? 'Processing…'} · {Math.round(doc.progress ?? 0)}%
                  </p>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(doc.progress ?? 0)} aria-label={`Processing ${doc.filename}`}>
                    <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${doc.progress ?? 0}%` }} />
                  </div>
                </>
              ) : doc.status === 'failed' ? (
                <p className="flex items-start gap-1 text-bad">
                  <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> Failed. {doc.error}
                </p>
              ) : (
                <p className="tabular-nums" title={`Added ${new Date(doc.upload_date).toLocaleString()}`}>
                  {doc.chunk_count} passages
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => remove(doc)}
              className="absolute right-0 top-2.5 rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-bad focus:opacity-100 group-hover:opacity-100"
              aria-label={`Delete ${doc.filename}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ol>
      {stats && (
        <p className="text-xs tabular-nums text-muted-foreground">
          {stats.chunks} passages indexed
        </p>
      )}
    </div>
  )
}
