import { type Page } from '@playwright/test'
import { randomPhone, uid } from '../support/api'
import { applicationCard, expect, row, test, toast } from '../support/fixtures'

interface Profile {
  name: string
  email: string
  phone: string
  dateOfBirth?: string
}

function newProfile(): Profile {
  const suffix = uid()
  return { name: `Priya ${suffix}`, email: `priya.${suffix}@mail.test`, phone: `+91 ${randomPhone()}` }
}

async function fillProfile(page: Page, profile: Profile) {
  await page.getByLabel(/^Full name/).fill(profile.name)
  if (profile.dateOfBirth) await page.getByLabel(/^Date of birth/).fill(profile.dateOfBirth)
  await page.getByLabel(/^Contact number/).fill(profile.phone)
  await page.getByLabel(/^Personal email/).fill(profile.email)
  await page.getByLabel(/^Current role/).fill('Senior Engineer')
  await page.getByLabel(/^Current company/).fill('Globex')
  await page.getByLabel(/^Level/).selectOption({ label: 'Senior' })
  await page.getByRole('spinbutton', { name: /^Current CTC/ }).fill('18.5')
  await page.getByLabel(/^Expected CTC/).fill('25')
  await page.getByLabel(/^Notice period/).selectOption({ label: '60 days' })
}

test.describe('Candidates', () => {
  test('adds a candidate with every field and submits them to a job', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const profile = { ...newProfile(), dateOfBirth: '1994-05-17' }
    await page.goto('/candidates/new')

    await fillProfile(page, profile)
    await page.getByLabel(/^Company email/).fill('priya@globex.example')
    await page.getByLabel(/^LinkedIn profile/).fill('https://www.linkedin.com/in/priya-e2e')
    await page.getByRole('checkbox', { name: /includes variable pay/i }).check()
    await page.getByLabel(/^Variable component/).fill('3')
    await page.getByLabel(/^Candidate notes/).fill('Strong on distributed systems.')
    await page.getByLabel(/^Job/).selectOption({ label: `${job.jobCode} · ${job.title} (Acme Corp)` })
    await page.getByRole('button', { name: 'Add candidate' }).click()

    await expect(toast(page, 'Candidate added')).toBeVisible()
    await expect(page).toHaveURL(/\/candidates\/\d+$/)
    await expect(page.getByRole('heading', { name: profile.name })).toBeVisible()
    await expect(page.getByText('Senior Engineer at Globex')).toBeVisible()
    await expect(page.getByText(/incl\. variable of/)).toBeVisible()
    await expect(page.getByText('Strong on distributed systems.')).toBeVisible()

    const card = applicationCard(page, job.title)
    await expect(card).toContainText('Screening')
  })

  test('date of birth is optional', async ({ adminPage: page }) => {
    const profile = newProfile()
    await page.goto('/candidates/new')
    await expect(page.getByLabel(/^Date of birth/)).not.toHaveAttribute('aria-required', 'true')
    await fillProfile(page, profile)
    await page.getByRole('button', { name: 'Add candidate' }).click()

    await expect(toast(page, 'Candidate added')).toBeVisible()
    await expect(page.getByText('Not provided')).toBeVisible()
  })

  test('validates required fields, age and LinkedIn URL', async ({ adminPage: page }) => {
    await page.goto('/candidates/new')
    await page.getByLabel(/^Date of birth/).fill('2020-01-01')
    await page.getByLabel(/^LinkedIn profile/).fill('https://example.com/me')
    await page.getByRole('button', { name: 'Add candidate' }).click()

    await expect(page.getByText('Full name is required.')).toBeVisible()
    await expect(page.getByText('Contact number is required.')).toBeVisible()
    await expect(page.getByText('Candidate must be between 16 and 80 years old.')).toBeVisible()
    await expect(page.getByText(/Enter a full LinkedIn URL/)).toBeVisible()
    await expect(page).toHaveURL(/\/candidates\/new$/)
  })

  test('warns about a duplicate and links to the existing profile', async ({ adminPage: page, adminApi }) => {
    const existing = await adminApi.createCandidate()
    const profile = { ...newProfile(), phone: existing.phone }
    await page.goto('/candidates/new')
    await fillProfile(page, profile)
    await page.getByRole('button', { name: 'Add candidate' }).click()

    const alert = page.getByRole('alert').filter({ hasText: 'Possible duplicate' })
    await expect(alert).toBeVisible()
    await alert.getByRole('link', { name: 'View existing candidate' }).click()
    await expect(page).toHaveURL(new RegExp(`/candidates/${existing.id}$`))
    await expect(page.getByRole('heading', { name: existing.fullName })).toBeVisible()
  })

  test('edits a candidate', async ({ adminPage: page, adminApi }) => {
    const candidate = await adminApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}`)
    await page.getByRole('link', { name: 'Edit' }).click()
    await expect(page.getByLabel(/^Full name/)).toHaveValue(candidate.fullName)
    await page.getByLabel(/^Current role/).fill('Staff Engineer')
    await page.getByRole('button', { name: 'Save changes' }).click()

    await expect(toast(page, 'Candidate updated')).toBeVisible()
    await expect(page.getByText('Staff Engineer at Globex')).toBeVisible()
  })

  test('submits an existing candidate to a job', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const candidate = await adminApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}`)
    await expect(page.getByText('Not submitted to any job')).toBeVisible()

    // Shown in the header and in the empty state.
    await page.getByRole('button', { name: 'Submit to job' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Submit to job' })
    await dialog.getByLabel(/^Job/).selectOption({ label: `${job.jobCode} · ${job.title} (Acme Corp)` })
    await dialog.getByLabel('Notes').fill('Referred by the team lead.')
    await dialog.getByRole('button', { name: 'Submit candidate' }).click()

    await expect(toast(page, 'Submitted for screening')).toBeVisible()
    await expect(applicationCard(page, job.title)).toContainText('Screening')
  })

  test('searches and filters the candidate list', async ({ adminPage: page, adminApi }) => {
    const suffix = uid()
    const job = await adminApi.createJob()
    const shortlisted = await adminApi.createCandidate({ fullName: `Shortlisted ${suffix}`, jobId: job.id })
    await adminApi.createCandidate({ fullName: `Waiting ${suffix}`, jobId: job.id })
    await adminApi.screen(shortlisted.applications[0].id, true)

    await page.goto('/candidates')
    await page.getByLabel('Search candidates').fill(suffix)
    await expect(row(page, `Shortlisted ${suffix}`)).toBeVisible()
    await expect(row(page, `Waiting ${suffix}`)).toBeVisible()

    await page.getByLabel('Filter by stage').selectOption('Shortlisted')
    await expect(row(page, `Shortlisted ${suffix}`)).toBeVisible()
    await expect(row(page, `Waiting ${suffix}`)).toHaveCount(0)
  })

  test('admins delete a candidate', async ({ adminPage: page, adminApi }) => {
    const candidate = await adminApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}`)
    await page.getByRole('button', { name: 'Delete candidate' }).click()
    await page.getByRole('dialog', { name: 'Delete candidate?' }).getByRole('button', { name: 'Delete candidate' }).click()

    await expect(toast(page, 'Candidate deleted')).toBeVisible()
    await expect(page).toHaveURL(/\/candidates$/)
  })

  test('recruiters cannot delete candidates', async ({ recruiterPage: page, recruiterApi }) => {
    const candidate = await recruiterApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}`)
    await expect(page.getByRole('heading', { name: candidate.fullName })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Delete candidate' })).toHaveCount(0)
  })
})
