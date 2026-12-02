import { Download, FileText, RotateCcw, Trash2, Upload } from 'lucide-react'
import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { saveBlob } from '@/lib/download'
import { cn, formatDate } from '@/lib/utils'
import { formatFileSize, RESUME_ACCEPT, RESUME_MAX_KB, resumeFileError, type Resume } from './candidateTypes'
import { useDownloadResume } from './useCandidates'

interface ResumeFieldProps {
  /** The resume already on file (edit only). */
  current: Resume | null
  candidateId?: number
  /** A file picked but not uploaded yet; it's uploaded when the form is saved. */
  pending: File | null
  onPendingChange: (file: File | null) => void
  /** True when the user asked to remove the current resume on save. */
  removed: boolean
  onRemovedChange: (removed: boolean) => void
}

/** Picks a resume for the candidate form. Nothing is uploaded until the form is saved. */
export function ResumeField({ current, candidateId, pending, onPendingChange, removed, onRemovedChange }: ResumeFieldProps) {
  const inputId = useId()
  const errorId = `${inputId}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const download = useDownloadResume()

  const pick = (file: File | undefined) => {
    if (!file) return
    const problem = resumeFileError(file)
    setError(problem)
    if (!problem) {
      onPendingChange(file)
      onRemovedChange(false)
    }
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    pick(event.dataTransfer.files[0])
  }

  const handleDownload = async () => {
    if (!current || !candidateId) return
    try {
      saveBlob(await download.mutateAsync(candidateId), current.fileName)
    } catch {
      toast.error('Unable to download the resume. Please try again.')
    }
  }

  const showCurrent = current && !removed && !pending

  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <label htmlFor={inputId} className="text-sm font-medium text-foreground">
        Resume
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={RESUME_ACCEPT}
        className="sr-only"
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        onChange={(event) => {
          pick(event.target.files?.[0])
          // Allow picking the same file again after removing it.
          event.target.value = ''
        }}
      />

      {pending ? (
        <FileRow
          name={pending.name}
          detail={`${formatFileSize(pending.size)} · uploads when you save`}
          actions={
            <Button size="sm" variant="ghost" onClick={() => onPendingChange(null)} aria-label={`Remove ${pending.name}`}>
              <Trash2 />
              Remove
            </Button>
          }
        />
      ) : showCurrent ? (
        <FileRow
          name={current.fileName}
          detail={`${formatFileSize(current.sizeBytes)} · uploaded ${formatDate(current.uploadedAt)}`}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={handleDownload} loading={download.isPending}>
                {!download.isPending && <Download />}
                Download
              </Button>
              <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
                <Upload />
                Replace
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onRemovedChange(true)} aria-label="Remove resume">
                <Trash2 />
              </Button>
            </>
          }
        />
      ) : (
        <div
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            'flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors',
            dragging ? 'border-primary bg-primary-soft/40' : 'bg-surface-muted/30',
            error && 'border-danger',
          )}
        >
          <Upload aria-hidden className="size-5 text-muted" />
          <p className="text-sm">
            Drag a file here, or{' '}
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => inputRef.current?.click()}
            >
              choose a file
            </button>
          </p>
          <p className="text-xs text-muted">PDF or Word (.pdf, .doc, .docx), up to {formatFileSize(RESUME_MAX_KB * 1024)}</p>
        </div>
      )}

      {removed && current && !pending && (
        <p className="flex items-center gap-2 text-xs text-muted">
          {current.fileName} will be removed when you save.
          <button
            type="button"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            onClick={() => onRemovedChange(false)}
          >
            <RotateCcw aria-hidden className="size-3" />
            Undo
          </button>
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

function FileRow({ name, detail, actions }: { name: string; detail: string; actions: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2.5">
      <FileText aria-hidden className="size-5 shrink-0 text-primary" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium" title={name}>
          {name}
        </span>
        <span className="text-xs text-muted">{detail}</span>
      </div>
      <div className="flex items-center gap-1">{actions}</div>
    </div>
  )
}
