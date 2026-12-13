import { AlertCircle, CheckCircle2, Loader2, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '../../components/ui/button'
import { Progress } from '../../components/ui/progress'
import type { DocumentsState } from '../../hooks/useDocuments'
import { formatBytes } from '../../lib/format'

const ALLOWED = ['.pdf', '.docx', '.txt', '.md']

export default function DocumentsPanel({ documents, stats, isUploading, upload, remove }: DocumentsState) {
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const pick = (next: File | undefined) => {
    if (!next) return
    const ext = next.name.slice(next.name.lastIndexOf('.')).toLowerCase()
    if (ALLOWED.includes(ext)) setFile(next)
    else toast.error(`${next.name} is not supported. Choose ${ALLOWED.join(', ')}.`)
  }

  const submit = async () => {
    if (file && (await upload(file))) setFile(null)
  }

  return (
    <div className="space-y-5">
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={ALLOWED.join(',')}
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          pick(e.dataTransfer.files[0])
        }}
        className={`w-full rounded-lg border-2 border-dashed border-foreground/40 p-6 text-center hover:border-foreground ${dragging ? 'bg-muted' : ''}`}
      >
        <Upload className="mx-auto mb-2 h-6 w-6" aria-hidden />
        <span className="block break-words font-bold">{file ? file.name : 'Drop a file or click to choose'}</span>
        <span className="block text-sm text-muted-foreground">PDF, DOCX, TXT or MD</span>
      </button>
      <Button className="w-full" disabled={!file || isUploading} onClick={submit}>
        {isUploading && <Loader2 className="animate-spin" />}
        {isUploading ? 'Uploading…' : 'Upload document'}
      </Button>

      {documents.length === 0 ? (
        <p className="text-muted-foreground">No documents yet. Upload one to start asking questions.</p>
      ) : (
        <ul className="divide-y">
          {documents.map((doc) => (
            <li key={doc.id} className="flex items-start gap-3 py-3">
              {doc.status === 'processing' ? (
                <Loader2 className="mt-1 h-4 w-4 shrink-0 animate-spin" aria-hidden />
              ) : doc.status === 'failed' ? (
                <AlertCircle className="mt-1 h-4 w-4 shrink-0 text-bad" aria-hidden />
              ) : (
                <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-good" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="break-words font-bold">{doc.filename}</p>
                {doc.status === 'processing' ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {doc.stage ?? 'Processing…'} {doc.progress != null && `${Math.round(doc.progress)}%`}
                    </p>
                    <Progress value={doc.progress ?? 0} className="mt-1" aria-label={`Processing ${doc.filename}`} />
                  </>
                ) : doc.status === 'failed' ? (
                  <p className="text-sm text-bad">Failed. {doc.error}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Ready · {doc.chunk_count} passages · {new Date(doc.upload_date).toLocaleDateString()}
                  </p>
                )}
              </div>
              <Button variant="ghost" size="icon" onClick={() => remove(doc)} aria-label={`Delete ${doc.filename}`}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {stats && (
        <p className="text-sm tabular-nums text-muted-foreground">
          {stats.documents} {stats.documents === 1 ? 'document' : 'documents'} · {stats.chunks} passages · {formatBytes(stats.storage_size)} index
        </p>
      )}
    </div>
  )
}
