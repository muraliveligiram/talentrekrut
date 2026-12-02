import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'
import { accounts, apiUrl, companies, type Role } from './env'

/** Short random suffix that keeps names, emails and phone numbers unique across parallel tests and reruns. */
export function uid(length = 6) {
  return Math.random().toString(36).slice(2, 2 + length)
}

/** A random 10-digit Indian mobile number; phone numbers must be unique per candidate. */
export function randomPhone() {
  return `9${Math.floor(100_000_000 + Math.random() * 899_999_999)}`
}

export interface Company {
  id: number
  name: string
}
export interface User {
  id: number
  email: string
  fullName: string
}
export interface Job {
  id: number
  jobCode: string
  title: string
  status: string
}
export interface Application {
  id: number
  candidateId: number
  candidateName: string
  stage: string
}
export interface Candidate {
  id: number
  fullName: string
  personalEmail: string
  phone: string
  applications: Application[]
}

export interface CandidateInput {
  fullName?: string
  email?: string
  phone?: string
  dateOfBirth?: string | null
  jobId?: number | null
}

export interface JobInput {
  title?: string
  companyName?: string
  rounds?: string[]
  status?: 'Draft' | 'Open' | 'OnHold' | 'Closed'
  /** Assign the seeded recruiter, so they can see and work the job. */
  assignRecruiter?: boolean
  skills?: string[]
}

/** Talks to the API as one signed-in user. Used to arrange test data quickly; the UI is what's under test. */
export class Api {
  private constructor(
    private readonly context: APIRequestContext,
    readonly token: string,
  ) {}

  static async login(email: string, password: string): Promise<Api> {
    const anonymous = await playwrightRequest.newContext({ baseURL: apiUrl })
    const response = await anonymous.post('/api/auth/login', { data: { email, password } })
    expect(response.status(), `sign-in for ${email}`).toBe(200)
    const { accessToken } = (await response.json()) as { accessToken: string }
    await anonymous.dispose()
    const context = await playwrightRequest.newContext({
      baseURL: apiUrl,
      extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
    })
    return new Api(context, accessToken)
  }

  static as(role: Role) {
    return Api.login(accounts[role].email, accounts[role].password)
  }

  /** Status code of a sign-in attempt, without throwing. */
  static async loginStatus(email: string, password: string) {
    const anonymous = await playwrightRequest.newContext({ baseURL: apiUrl })
    const response = await anonymous.post('/api/auth/login', { data: { email, password } })
    await anonymous.dispose()
    return response.status()
  }

  async dispose() {
    await this.context.dispose()
  }

  private async send<T>(method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, data?: unknown): Promise<T> {
    const response = await this.context[method](url, data === undefined ? undefined : { data })
    if (!response.ok()) {
      throw new Error(`${method.toUpperCase()} ${url} failed with ${response.status()}: ${await response.text()}`)
    }
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  get<T>(url: string) {
    return this.send<T>('get', url)
  }

  post<T>(url: string, data?: unknown) {
    return this.send<T>('post', url, data ?? {})
  }

  put<T>(url: string, data: unknown) {
    return this.send<T>('put', url, data)
  }

  patch<T>(url: string, data: unknown) {
    return this.send<T>('patch', url, data)
  }

  delete(url: string) {
    return this.send<void>('delete', url)
  }

  // --- Companies -------------------------------------------------------------------------------

  async findCompany(name: string): Promise<Company | undefined> {
    const page = await this.get<{ items: Company[] }>(`/api/companies?search=${encodeURIComponent(name)}&pageSize=50`)
    return page.items.find((company) => company.name === name)
  }

  async ensureCompany(name: string): Promise<Company> {
    return (await this.findCompany(name)) ?? this.post<Company>('/api/companies', { name, isActive: true, industry: 'Software' })
  }

  createCompany(name = `Company ${uid()}`) {
    return this.post<Company>('/api/companies', { name, isActive: true, industry: 'Fintech', city: 'Bengaluru' })
  }

  // --- Users -----------------------------------------------------------------------------------

  async findUser(email: string): Promise<User | undefined> {
    const page = await this.get<{ items: User[] }>(`/api/users?search=${encodeURIComponent(email)}&pageSize=50`)
    return page.items.find((user) => user.email.toLowerCase() === email.toLowerCase())
  }

  async ensureUser(input: { email: string; password: string; fullName: string; roles: string[]; companyId?: number }) {
    return (
      (await this.findUser(input.email)) ??
      this.post<User>('/api/users', { ...input, companyId: input.companyId ?? null })
    )
  }

  createUser(input: { fullName?: string; roles?: string[]; companyId?: number; password?: string } = {}) {
    const suffix = uid()
    return this.post<User>('/api/users', {
      fullName: input.fullName ?? `User ${suffix}`,
      email: `user.${suffix}@e2e.test`,
      password: input.password ?? 'Temp-Pass-12345',
      roles: input.roles ?? ['Recruiter'],
      companyId: input.companyId ?? null,
    }).then((user) => ({ ...user, password: input.password ?? 'Temp-Pass-12345' }))
  }

  async recruiterId(email = accounts.recruiter.email): Promise<number> {
    const recruiters = await this.get<{ id: number; email?: string; fullName: string }[]>('/api/users/recruiters')
    const match = recruiters.find((recruiter) =>
      recruiter.email ? recruiter.email === email : recruiter.fullName === accounts.recruiter.fullName,
    )
    if (!match) throw new Error(`Recruiter ${email} not found`)
    return match.id
  }

  // --- Skills ----------------------------------------------------------------------------------

  async ensureSkills(...names: string[]): Promise<Record<string, number>> {
    const result = await this.post<{ created: { id: number; name: string }[]; existing: { id: number; name: string }[] }>(
      '/api/skills',
      { names, category: 'Other' },
    )
    return Object.fromEntries([...result.created, ...result.existing].map((skill) => [skill.name, skill.id]))
  }

  // --- Jobs ------------------------------------------------------------------------------------

  async createJob(input: JobInput = {}): Promise<Job> {
    const company = await this.ensureCompany(input.companyName ?? companies.client)
    const skillNames = input.skills ?? ['TypeScript']
    const skills = await this.ensureSkills(...skillNames)
    const job = await this.createJobWithRetry({
      companyId: company.id,
      title: input.title ?? `Engineer ${uid()}`,
      description: 'Created by the end-to-end suite.',
      minExperienceYears: 2,
      maxExperienceYears: 8,
      openings: 2,
      location: 'Bengaluru',
      employmentType: 'FullTime',
      workMode: 'Hybrid',
      interviewRounds: input.rounds ?? ['Technical'],
      skills: skillNames.map((name) => ({ skillId: skills[name], skillType: 'Primary' })),
    })
    const status = input.status ?? 'Open'
    if (status !== 'Draft') await this.send('patch', `/api/jobs/${job.id}/status`, { status })
    if (input.assignRecruiter) {
      await this.post(`/api/jobs/${job.id}/assignments`, { recruiterUserId: await this.recruiterId() })
    }
    return { ...job, status }
  }

  /**
   * Known API issue: job codes are "highest number + 1", read and written in two steps, so two jobs
   * created at the same moment collide and the second gets 409 "A job with this generated code already
   * exists". Parallel workers hit this; retry so arranging data stays reliable. The UI test that creates
   * a job through the form does not retry.
   */
  private async createJobWithRetry(body: unknown, attempts = 5): Promise<Job> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.post<Job>('/api/jobs', body)
      } catch (error) {
        const conflict = error instanceof Error && error.message.includes('generated code already exists')
        if (!conflict || attempt >= attempts) throw error
        await new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 200))
      }
    }
  }

  // --- Candidates and the hiring workflow ------------------------------------------------------

  createCandidate(input: CandidateInput = {}): Promise<Candidate> {
    const suffix = uid()
    return this.post<Candidate>('/api/candidates', {
      fullName: input.fullName ?? `Candidate ${suffix}`,
      currentRole: 'Software Engineer',
      currentCompany: 'Globex',
      level: 'Senior',
      dateOfBirth: input.dateOfBirth === undefined ? '1994-05-17' : input.dateOfBirth,
      phone: input.phone ?? randomPhone(),
      personalEmail: input.email ?? `cand.${suffix}@mail.test`,
      companyEmail: null,
      currentCtcLpa: 18.5,
      currentCtcIncludesVariable: false,
      variablePayLpa: null,
      expectedCtcLpa: 25,
      noticePeriodDays: 60,
      linkedInUrl: null,
      notes: 'Seeded by the end-to-end suite.',
      jobId: input.jobId ?? null,
    })
  }

  /** Uploads a resume straight to the API and returns the status code. */
  async uploadResumeStatus(candidateId: number, file: { name: string; mimeType: string; buffer: Buffer }) {
    const response = await this.context.put(`/api/candidates/${candidateId}/resume`, { multipart: { file } })
    return response.status()
  }

  applications(jobId: number) {
    return this.get<Application[]>(`/api/jobs/${jobId}/applications`)
  }

  screen(applicationId: number, shortlisted: boolean) {
    return this.post<Application>(`/api/applications/${applicationId}/screening`, { shortlisted })
  }

  scheduleInterview(applicationId: number, daysFromNow = 2) {
    const scheduledAt = new Date(Date.now() + daysFromNow * 86_400_000).toISOString()
    return this.post<Application>(`/api/applications/${applicationId}/interview`, { scheduledAt })
  }

  recordOutcome(applicationId: number, passed: boolean) {
    return this.post<Application>(`/api/applications/${applicationId}/outcome`, {
      passed,
      rejectionReasons: passed ? [] : ['SkillMismatch'],
    })
  }

  /** Takes an application from Screening to Selected on a one-round job. */
  async selectCandidate(applicationId: number) {
    await this.screen(applicationId, true)
    await this.scheduleInterview(applicationId)
    return this.recordOutcome(applicationId, true)
  }
}
