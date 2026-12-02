import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { saveBlob } from '@/lib/download'
import { useDownloadResume } from './useCandidates'

interface ResumeDownloadButtonProps {
  candidateId: number
  candidateName: string
  fileName: string
  /** "icon" for dense tables; "button" shows the label. */
  variant?: 'icon' | 'button'
}

/**
 * Downloads a candidate's resume. Goes through the API with the sign-in token, so a plain link
 * won't do; the file is saved under its original name.
 */
export function ResumeDownloadButton({ candidateId, candidateName, fileName, variant = 'button' }: ResumeDownloadButtonProps) {
  const download = useDownloadResume()

  const handleClick = async () => {
    try {
      saveBlob(await download.mutateAsync(candidateId), fileName)
    } catch {
      toast.error('Unable to download the resume. Please try again.', { description: fileName })
    }
  }

  if (variant === 'icon') {
    return (
      <Button
        size="icon-sm"
        variant="ghost"
        onClick={handleClick}
        loading={download.isPending}
        aria-label={`Download resume of ${candidateName}`}
        title={`Download ${fileName}`}
      >
        {!download.isPending && <Download />}
      </Button>
    )
  }

  return (
    <Button size="sm" variant="outline" onClick={handleClick} loading={download.isPending}>
      {!download.isPending && <Download />}
      Download resume
    </Button>
  )
}
