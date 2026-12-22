import { CloudUpload, Loader2, Upload } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'

export const ALLOWED = ['.pdf', '.docx', '.txt', '.md']
const MAX_MB = 50 // matches the backend's MAX_FILE_SIZE

/** Returns an error message, or null when the file can be uploaded. */
export function checkFile(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (!ALLOWED.includes(ext)) return `${file.name} is not supported. Choose a PDF, DOCX, TXT or MD file.`
  if (file.size > MAX_MB * 1024 * 1024) return `${file.name} is larger than ${MAX_MB} MB.`
  return null
}

interface Props {
  upload: (file: File) => unknown
  isUploading: boolean
  /** icon: a single button for the collapsed sidebar; large: the empty chat screen. */
  variant?: 'panel' | 'icon' | 'large'
}

/** The one obvious place to add a document: click to browse or drop a file on it. */
export default function UploadDropzone({ upload, isUploading, variant = 'panel' }: Props) {
  const [over, setOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const send = (file: File | undefined) => {
    if (!file) return
    const problem = checkFile(file)
    if (problem) toast.error(problem)
    else upload(file)
  }
  const drag = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      send(e.dataTransfer.files[0])
    },
  }
  const input = (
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
  )
  const browse = () => inputRef.current?.click()

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={browse}
        disabled={isUploading}
        {...drag}
        className={`press grid size-10 place-items-center rounded-lg bg-foreground text-background hover:opacity-90 disabled:opacity-60 ${over ? 'ring-4 ring-foreground/20' : ''}`}
        aria-label="Upload document"
        title="Upload document (PDF, DOCX, TXT, MD)"
      >
        {input}
        {isUploading ? <Loader2 className="size-[18px] animate-spin" /> : <Upload className="size-[18px]" />}
      </button>
    )
  }

  const large = variant === 'large'
  return (
    <button
      type="button"
      onClick={browse}
      disabled={isUploading}
      {...drag}
      aria-label="Upload document. PDF, DOCX, TXT or MD, up to 50 MB. Click to browse or drop a file."
      className={`press group flex w-full items-center rounded-xl border border-dashed active:scale-[0.98] disabled:cursor-progress ${
        large ? 'flex-col gap-3 px-6 py-10 text-center' : 'gap-2.5 px-2.5 py-3 text-left'
      } ${over ? 'border-foreground bg-tint' : 'border-input bg-background hover:border-foreground/50 hover:bg-accent/60'}`}
    >
      {input}
      <span
        className={`grid shrink-0 place-items-center rounded-full bg-foreground text-background transition-transform duration-300 group-hover:-translate-y-0.5 ${large ? 'size-12' : 'size-8'} ${
          over ? '-translate-y-1 scale-110' : ''
        }`}
        aria-hidden
      >
        {isUploading ? <Loader2 className={`${large ? 'size-6' : 'size-4'} animate-spin`} /> : <CloudUpload className={large ? 'size-6' : 'size-4'} />}
      </span>
      <span className={`flex min-w-0 flex-col ${large ? 'gap-1' : ''}`}>
        <span className={`font-semibold ${large ? 'text-lg' : 'text-sm'}`}>{isUploading ? 'Uploading…' : over ? 'Drop to upload' : 'Upload document'}</span>
        <span className="text-xs text-muted-foreground">
          {large ? 'Drag a file here or ' : 'Drop a file or '}
          <span className="font-medium text-foreground underline underline-offset-2">browse</span>
        </span>
        <span className="text-[11px] text-muted-foreground">PDF, DOCX, TXT, MD · <span className="whitespace-nowrap">up to 50 MB</span></span>
      </span>
    </button>
  )
}
