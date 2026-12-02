import { http } from '@/api/http'
import { fileNameFromDisposition } from '@/lib/download'
import type {
  Application,
  ApplicationStage,
  Candidate,
  CandidateFilters,
  CandidatePage,
  CandidateWriteRequest,
  NotJoiningReason,
  RejectionReason,
} from './candidateTypes'

export async function getCandidates(filters: CandidateFilters, page: number, pageSize: number) {
  const response = await http.get<CandidatePage>('/candidates', {
    params: {
      search: filters.search || undefined,
      level: filters.level || undefined,
      stage: filters.stage || undefined,
      page,
      pageSize,
    },
  })
  return response.data
}

export async function getCandidate(id: string) {
  return (await http.get<Candidate>(`/candidates/${id}`)).data
}

export async function createCandidate(request: CandidateWriteRequest & { jobId: number | null }) {
  return (await http.post<Candidate>('/candidates', request)).data
}

export async function updateCandidate(id: string, request: CandidateWriteRequest) {
  return (await http.put<Candidate>(`/candidates/${id}`, request)).data
}

export async function uploadResume(candidateId: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  // The client defaults to JSON, which would make axios serialise the FormData as JSON. Marking it
  // multipart keeps it as a file upload; the browser adds the boundary to the header itself.
  const response = await http.put<Candidate>(`/candidates/${candidateId}/resume`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function removeResume(candidateId: number) {
  return (await http.delete<Candidate>(`/candidates/${candidateId}/resume`)).data
}

/** Downloads the resume through the API (it needs the sign-in token, so a plain link won't do). */
export async function downloadResume(candidateId: number) {
  return (await http.get<Blob>(`/candidates/${candidateId}/resume`, { responseType: 'blob' })).data
}

export async function deleteCandidate(id: number) {
  await http.delete(`/candidates/${id}`)
}

export async function submitToJob(candidateId: number, jobId: number, notes: string) {
  return (await http.post<Application>(`/candidates/${candidateId}/applications`, { jobId, notes: notes || null })).data
}

export async function getJobApplications(jobId: string) {
  return (await http.get<Application[]>(`/jobs/${jobId}/applications`)).data
}

export async function removeApplication(id: number) {
  await http.delete(`/applications/${id}`)
}

export async function screenApplication(
  id: number,
  request: { shortlisted: boolean; rejectionReasons: RejectionReason[]; notes: string | null },
) {
  return (await http.post<Application>(`/applications/${id}/screening`, request)).data
}

export async function scheduleInterview(id: number, request: { scheduledAt: string; notes: string | null }) {
  return (await http.post<Application>(`/applications/${id}/interview`, request)).data
}

export async function recordOutcome(
  id: number,
  request: { passed: boolean; rejectionReasons: RejectionReason[]; notes: string | null },
) {
  return (await http.post<Application>(`/applications/${id}/outcome`, request)).data
}

export async function setJoiningDate(id: number, request: { joiningDate: string; notes: string | null }) {
  return (await http.post<Application>(`/applications/${id}/joining-date`, request)).data
}

export async function recordJoining(
  id: number,
  request: { joined: boolean; notJoiningReasons: NotJoiningReason[]; notes: string | null },
) {
  return (await http.post<Application>(`/applications/${id}/joining`, request)).data
}

export async function getPipelineStats(from: Date, to: Date) {
  const response = await http.get<{ activeCandidates: number; interviewsInRange: number }>('/applications/stats', {
    params: { from: from.toISOString(), to: to.toISOString() },
  })
  return response.data
}

/** Downloads every candidate on a job as an Excel workbook, with times in the browser's time zone. */
/** Narrows an export. With application IDs, only those candidates; otherwise everything matching the filters. */
export interface JobExportOptions {
  applicationIds?: number[]
  stage?: ApplicationStage
  /** Profile created on or after this date (yyyy-mm-dd). */
  createdFrom?: string
  /** Profile created on or before this date (yyyy-mm-dd). */
  createdTo?: string
}

export async function exportJobApplications(jobId: string, options: JobExportOptions = {}) {
  const response = await http.get<Blob>(`/jobs/${jobId}/applications/export`, {
    params: {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      applicationIds: options.applicationIds?.length ? options.applicationIds : undefined,
      stage: options.stage || undefined,
      createdFrom: options.createdFrom || undefined,
      createdTo: options.createdTo || undefined,
    },
    // Repeat the key (applicationIds=1&applicationIds=2), which ASP.NET Core binds to an array.
    paramsSerializer: { indexes: null },
    responseType: 'blob',
  })
  const fileName = fileNameFromDisposition(response.headers['content-disposition'], `job-${jobId}-candidates.xlsx`)
  return { blob: response.data, fileName }
}

export interface SubmissionOutcomes {
  submitted: number
  inProgress: number
  notShortlisted: number
  /** Selected and waiting to join. */
  selected: number
  rejected: number
  joined: number
  notJoined: number
}

export interface RecruiterActivity {
  userId: number
  name: string
  processed: number
  submitted: number
  shortlisted: number
  notShortlisted: number
  selected: number
  rejected: number
}

export interface PipelineInsights {
  days: number
  from: string
  to: string
  selectedCount: number
  outcomes: SubmissionOutcomes
  recruiters: RecruiterActivity[]
}

export async function getPipelineInsights(days: number) {
  return (await http.get<PipelineInsights>('/applications/insights', { params: { days } })).data
}
