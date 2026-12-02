import { type Page } from '@playwright/test'
import { uid } from '../support/api'
import { accounts, companies } from '../support/env'
import { expect, row, test, toast } from '../support/fixtures'

/** Picks a skill in one of the job form's skill comboboxes. */
async function pickSkill(page: Page, field: RegExp, skill: string) {
  const input = page.getByLabel(field)
  await input.click()
  await input.fill(skill)
  await page.getByRole('option', { name: skill, exact: true }).click()
}

test.describe('Jobs', () => {
  test('admin creates a job with interview rounds and skills, then opens it', async ({ adminPage: page }) => {
    const title = `Platform Engineer ${uid()}`
    await page.goto('/jobs')
    await page.getByRole('link', { name: 'Add job' }).first().click()
    await expect(page.getByRole('heading', { name: 'Create job' })).toBeVisible()

    await page.getByLabel(/^Company/).selectOption({ label: companies.client })
    await page.getByLabel(/^Job title/).fill(title)
    await page.getByLabel('Description').fill('Own the developer platform.')
    await page.getByLabel('Minimum experience (years)').fill('4')
    await page.getByLabel('Maximum experience (years)').fill('9')
    await page.getByLabel('Openings').fill('2')
    await page.getByLabel('Location').fill('Hyderabad')

    await page.getByLabel(/^Number of rounds/).selectOption('3')
    await page.getByLabel(/^Round 1 name/).fill('Coding')
    await page.getByLabel(/^Round 2 name/).fill('Face to face')
    await page.getByLabel(/^Round 3 name/).fill('HR discussion')

    await pickSkill(page, /^Primary skills/, 'TypeScript')
    await pickSkill(page, /^Secondary skills/, 'React')
    await page.getByRole('button', { name: 'Save job' }).click()

    await expect(toast(page, 'Job created')).toBeVisible()
    await expect(page).toHaveURL(/\/jobs\/\d+$/)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    // Rounds are shown in order under "Interview process"; skills under their groups.
    await expect(page.locator('body')).toContainText(/Interview process.*Round 1: Coding.*Round 2: Face to face.*Round 3: HR discussion/)
    await expect(page.locator('body')).toContainText(/Primary\s*TypeScript\s*Secondary\s*React/)

    // New jobs start as drafts; opening them lets candidates be submitted.
    await expect(page.getByLabel('Job status')).toHaveValue('Draft')
    await page.getByLabel('Job status').selectOption('Open')
    await expect(toast(page, 'Status changed to Open')).toBeVisible()
  })

  test('validates the job form', async ({ adminPage: page }) => {
    await page.goto('/jobs/new')
    await page.getByLabel(/^Number of rounds/).selectOption('2')
    await page.getByLabel(/^Round 1 name/).fill('Technical')
    await page.getByLabel(/^Round 2 name/).fill('technical')
    await page.getByRole('button', { name: 'Save job' }).click()

    await expect(page.getByLabel(/^Company/)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel(/^Job title/)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('Each round needs a different name.')).toBeVisible()
    await expect(page).toHaveURL(/\/jobs\/new$/)
  })

  test('quick-add fills round names', async ({ adminPage: page }) => {
    await page.goto('/jobs/new')
    await page.getByRole('button', { name: '+ HR discussion' }).click()
    await expect(page.getByLabel(/^Round 1 name/)).toHaveValue('HR discussion')
  })

  test('admin edits a job', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob({ status: 'Draft' })
    await page.goto(`/jobs/${job.id}`)
    await page.getByRole('link', { name: 'Edit job' }).click()
    await expect(page.getByLabel(/^Job title/)).toHaveValue(job.title)
    await page.getByLabel(/^Job title/).fill(`${job.title} (Senior)`)
    await page.getByRole('button', { name: 'Save job' }).click()

    await expect(toast(page, 'Job updated')).toBeVisible()
    await expect(page.getByRole('heading', { name: `${job.title} (Senior)` })).toBeVisible()
  })

  test('admin assigns and removes a recruiter', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    await page.goto(`/jobs/${job.id}`)
    await page.getByLabel('Recruiter', { exact: true }).selectOption({ label: accounts.recruiter.fullName })
    await page.getByRole('button', { name: 'Assign' }).click()
    await expect(toast(page, 'Recruiter assigned')).toBeVisible()

    await page.getByRole('button', { name: `Remove ${accounts.recruiter.fullName}` }).click()
    await expect(toast(page, 'Recruiter removed')).toBeVisible()
  })

  test('the jobs list shows how many candidates each job has', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    await adminApi.createCandidate({ jobId: job.id })
    await adminApi.createCandidate({ jobId: job.id })
    await page.goto('/jobs')
    await page.getByLabel('Search jobs').fill(job.title)

    const count = page.getByRole('link', { name: `2 candidates submitted to ${job.title}` })
    await expect(count).toHaveText('2')
    await count.click()
    await expect(page).toHaveURL(new RegExp(`/jobs/${job.id}$`))
    await expect(page.getByText('Pipeline')).toBeVisible()
  })

  test('filters jobs by status', async ({ adminPage: page, adminApi }) => {
    const suffix = uid()
    const onHold = await adminApi.createJob({ title: `Hold ${suffix}`, status: 'OnHold' })
    const open = await adminApi.createJob({ title: `Live ${suffix}`, status: 'Open' })
    await page.goto('/jobs')
    await page.getByLabel('Search jobs').fill(suffix)
    await expect(row(page, open.title)).toBeVisible()
    await page.getByLabel('Filter by status').selectOption('OnHold')
    await expect(row(page, onHold.title)).toBeVisible()
    await expect(row(page, open.title)).toHaveCount(0)
  })

  test('recruiters only see jobs assigned to them and cannot edit', async ({ recruiterPage: page, adminApi }) => {
    const suffix = uid()
    const mine = await adminApi.createJob({ title: `Mine ${suffix}`, assignRecruiter: true })
    const other = await adminApi.createJob({ title: `Other ${suffix}` })
    await page.goto('/jobs')
    await page.getByLabel('Search jobs').fill(suffix)
    await expect(row(page, mine.title)).toBeVisible()
    await expect(row(page, other.title)).toHaveCount(0)

    await page.goto(`/jobs/${mine.id}`)
    await expect(page.getByRole('heading', { name: mine.title })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Edit job' })).toHaveCount(0)
    await expect(page.getByLabel('Job status')).toHaveCount(0)
  })
})
