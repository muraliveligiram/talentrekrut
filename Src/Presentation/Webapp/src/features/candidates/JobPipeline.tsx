import { FileSpreadsheet, UserPlus, UserSquare2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/alert'
import { Button, ButtonLink } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Checkbox, Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { getErrorMessage } from '@/lib/api-error'
import { saveBlob } from '@/lib/download'
import { cn } from '@/lib/utils'
import { ApplicationCard } from './ApplicationCard'
import { STAGES, stageLabels, type Application, type ApplicationStage } from './candidateTypes'
import { RemoveApplicationDialog } from './RemoveApplicationDialog'
import { useExportJobApplications, useJobApplications } from './useCandidates'
import { WorkflowDialog, type WorkflowAction } from './WorkflowDialogs'

interface JobPipelineProps {
  jobId: string
  isOpen: boolean
  /**
   * Staff can add candidates, export and open profiles. Vendors only move candidates through
   * the workflow and see a redacted view.
   */
  isStaff?: boolean
  /** Admins can remove candidates from the job. */
  isAdmin?: boolean
}

/** The local calendar date ("yyyy-mm-dd") of an ISO timestamp, to compare with date inputs. */
function localDate(iso: string) {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function JobPipeline({ jobId, isOpen, isStaff = true, isAdmin = false }: JobPipelineProps) {
  const [removing, setRemoving] = useState<Application | null>(null)
  const query = useJobApplications(jobId)
  const exportToExcel = useExportJobApplications()
  const [filter, setFilter] = useState<ApplicationStage | ''>('')
  const [createdFrom, setCreatedFrom] = useState('')
  const [createdTo, setCreatedTo] = useState('')
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(new Set())
  const [workflow, setWorkflow] = useState<{ id: number; action: WorkflowAction } | null>(null)
  const applications = query.data ?? []

  const rangeInvalid = Boolean(createdFrom && createdTo && createdFrom > createdTo)
  const hasDateFilter = Boolean(createdFrom || createdTo)
  // The profile-created date range narrows the list (and the stage counts); the stage chip narrows it further.
  const inRange = rangeInvalid
    ? []
    : applications.filter((application) => {
        const created = localDate(application.candidateCreatedAt)
        return (!createdFrom || created >= createdFrom) && (!createdTo || created <= createdTo)
      })
  const counts = Object.fromEntries(
    STAGES.map((stage) => [stage, inRange.filter((application) => application.stage === stage).length]),
  ) as Record<ApplicationStage, number>
  const visible = filter ? inRange.filter((application) => application.stage === filter) : inRange
  // Ticked candidates hidden by a filter don't count, so the export always matches what's on screen.
  const selectedVisible = visible.filter((application) => selectedIds.has(application.id))
  const allVisibleSelected = visible.length > 0 && selectedVisible.length === visible.length
  const isFiltered = Boolean(filter) || hasDateFilter

  const selectAllRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selectedVisible.length > 0 && !allVisibleSelected
    }
  }, [selectedVisible.length, allVisibleSelected])

  const toggle = (id: number, selected: boolean) =>
    setSelectedIds((current) => {
      const next = new Set(current)
      if (selected) next.add(id)
      else next.delete(id)
      return next
    })
  const toggleAllVisible = (selected: boolean) =>
    setSelectedIds((current) => {
      const next = new Set(current)
      for (const application of visible) {
        if (selected) next.add(application.id)
        else next.delete(application.id)
      }
      return next
    })

  const exportCount = selectedVisible.length || visible.length
  const exportLabel = selectedVisible.length
    ? `Export selected (${selectedVisible.length})`
    : isFiltered
      ? `Export ${visible.length} shown`
      : 'Export to Excel'

  const handleExport = async () => {
    try {
      const { blob, fileName } = await exportToExcel.mutateAsync(
        selectedVisible.length
          ? { jobId, applicationIds: selectedVisible.map((application) => application.id) }
          : {
              jobId,
              stage: filter || undefined,
              createdFrom: createdFrom || undefined,
              createdTo: createdTo || undefined,
            },
      )
      saveBlob(blob, fileName)
      toast.success('Export ready', {
        description: `${exportCount} candidate${exportCount === 1 ? '' : 's'} · ${fileName}`,
      })
    } catch {
      toast.error('Unable to export candidates. Please try again.')
    }
  }

  const clearDates = () => {
    setCreatedFrom('')
    setCreatedTo('')
  }

  const active = workflow ? (applications.find((application) => application.id === workflow.id) ?? null) : null

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>
          Pipeline <span className="font-normal text-muted">({applications.length})</span>
        </CardTitle>
        <div className="flex flex-wrap gap-2">
          {isStaff && applications.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleExport}
              loading={exportToExcel.isPending}
              disabled={visible.length === 0}
              title={
                selectedVisible.length
                  ? `Download the ${selectedVisible.length} selected candidates as an Excel file`
                  : `Download ${isFiltered ? 'the' : 'all'} ${visible.length} candidates shown as an Excel file`
              }
            >
              {!exportToExcel.isPending && <FileSpreadsheet />}
              {exportLabel}
            </Button>
          )}
          {isStaff && isOpen && (
            <ButtonLink to={`/candidates/new?jobId=${jobId}`} size="sm" variant="outline">
              <UserPlus />
              Add candidate
            </ButtonLink>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {applications.length > 0 && (
          <>
            <div role="group" aria-label="Filter by stage" className="flex flex-wrap gap-1.5">
              {(['', ...STAGES] as const).map((stage) => (
                <button
                  key={stage || 'all'}
                  type="button"
                  aria-pressed={filter === stage}
                  onClick={() => setFilter(stage)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    filter === stage
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'text-muted hover:bg-surface-muted hover:text-foreground',
                  )}
                >
                  {stage ? stageLabels[stage] : 'All'}{' '}
                  <span className="tabular-nums opacity-75">{stage ? counts[stage] : inRange.length}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-surface-muted/40 px-3 py-2.5">
              {isStaff ? (
                <div className="flex items-center gap-3 text-sm">
                  <label className="flex items-center gap-2 font-medium">
                    <Checkbox
                      ref={selectAllRef}
                      checked={allVisibleSelected}
                      disabled={visible.length === 0}
                      onChange={(event) => toggleAllVisible(event.target.checked)}
                    />
                    Select all shown
                  </label>
                  {selectedVisible.length > 0 && (
                    <span className="flex items-center gap-2 text-muted">
                      <span aria-live="polite">{selectedVisible.length} selected</span>
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() => setSelectedIds(new Set())}
                      >
                        Clear
                      </button>
                    </span>
                  )}
                </div>
              ) : (
                <span />
              )}

              <fieldset className="flex flex-wrap items-end gap-2">
                <legend className="sr-only">Profile created between</legend>
                <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                  Profile created from
                  <Input
                    type="date"
                    className="h-8 w-40"
                    value={createdFrom}
                    max={createdTo || undefined}
                    onChange={(event) => setCreatedFrom(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                  To
                  <Input
                    type="date"
                    className="h-8 w-40"
                    value={createdTo}
                    min={createdFrom || undefined}
                    onChange={(event) => setCreatedTo(event.target.value)}
                  />
                </label>
                {hasDateFilter && (
                  <Button size="sm" variant="ghost" onClick={clearDates}>
                    Clear dates
                  </Button>
                )}
              </fieldset>
            </div>
            {rangeInvalid && (
              <p role="alert" className="text-sm text-danger">
                The start date must be on or before the end date.
              </p>
            )}
          </>
        )}

        {query.isError ? (
          <Alert>{getErrorMessage(query.error, 'Unable to load the pipeline.')}</Alert>
        ) : query.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : applications.length === 0 ? (
          <EmptyState
            icon={UserSquare2}
            title="No candidates yet"
            description={
              !isStaff
                ? 'Candidates submitted for this job will appear here.'
                : isOpen
                  ? 'Add a candidate to start screening for this job.'
                  : 'Open this job to accept candidates.'
            }
          />
        ) : visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">
            {hasDateFilter ? 'No candidates match these filters.' : 'No candidates in this stage.'}
          </p>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {visible.map((application) => (
              <ApplicationCard
                key={application.id}
                application={application}
                context="job"
                linkToCandidate={isStaff}
                onRemove={isAdmin ? setRemoving : undefined}
                onAction={(app: Application, action) => setWorkflow({ id: app.id, action })}
                selection={
                  isStaff
                    ? { selected: selectedIds.has(application.id), onChange: (selected) => toggle(application.id, selected) }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </CardContent>
      <WorkflowDialog application={active} action={workflow?.action ?? null} onClose={() => setWorkflow(null)} />
      {isAdmin && <RemoveApplicationDialog application={removing} onClose={() => setRemoving(null)} />}
    </Card>
  )
}
