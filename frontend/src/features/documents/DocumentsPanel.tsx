import { AlertCircle, FileText, Loader2, Trash2 } from 'lucide-react'
import type { DocumentsState } from '../../hooks/useDocuments'
import UploadDropzone from './UploadDropzone'

/** The document library: a clear upload zone, then the list with progress and delete. `compact` shows icons only (collapsed sidebar). */
export default function DocumentsPanel({ documents, stats, loaded, isUploading, upload, remove, compact = false }: DocumentsState & { compact?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {compact ? (
        <div className="flex justify-center">
          <UploadDropzone upload={upload} isUploading={isUploading} variant="icon" />
        </div>
      ) : (
        <>
          <h2 className="px-2 text-xs font-medium text-muted-foreground">
            Documents <span className="tabular-nums">{loaded ? `· ${documents.length}` : ''}</span>
          </h2>
          <UploadDropzone upload={upload} isUploading={isUploading} />
        </>
      )}

      <ol className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden">
        {!loaded &&
          [0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2">
              <div className="size-4 shimmer" />
              {!compact && <div className="h-3.5 flex-1 shimmer" />}
            </li>
          ))}
        {loaded && documents.length === 0 && !compact && <li className="px-2 py-1 text-xs text-muted-foreground">No documents yet. Your uploads appear here.</li>}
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
              <div className="flex items-start gap-3">
                <Icon className={`mt-0.5 size-[18px] shrink-0 ${busy ? 'animate-spin text-muted-foreground' : failed ? 'text-bad' : 'text-muted-foreground'}`} aria-hidden />
                {!compact && (
                  <>
                    <span className="min-w-0 flex-1 group-focus-within:pr-6 group-hover:pr-6 [@media(hover:none)]:pr-6">
                      <span className="block truncate text-sm font-medium" title={doc.filename}>
                        {doc.filename}
                      </span>
                      {!busy && !failed && (
                        <span className="block text-xs tabular-nums text-muted-foreground">
                          {doc.chunk_count} {doc.chunk_count === 1 ? 'passage' : 'passages'}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(doc)}
                      className="press absolute right-2 grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 hover:bg-bad/10 hover:text-bad focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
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
      {stats && !compact && documents.length > 1 && <p className="px-2 text-xs tabular-nums text-muted-foreground">{stats.chunks} passages indexed</p>}
    </div>
  )
}
