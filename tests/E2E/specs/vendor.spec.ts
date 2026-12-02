import { uid } from '../support/api'
import { companies } from '../support/env'
import { applicationCard, expect, row, test, toast } from '../support/fixtures'

test.describe('Vendor experience', () => {
  test("vendors only see their own company's published jobs", async ({ vendorPage: page, adminApi }) => {
    const suffix = uid()
    const own = await adminApi.createJob({ title: `Vendor open ${suffix}`, companyName: companies.vendor })
    const draft = await adminApi.createJob({ title: `Vendor draft ${suffix}`, companyName: companies.vendor, status: 'Draft' })
    const otherClient = await adminApi.createJob({ title: `Client open ${suffix}`, companyName: companies.client })

    await page.goto('/jobs')
    await page.getByLabel('Search jobs').fill(suffix)
    await expect(row(page, own.title)).toBeVisible()
    await expect(row(page, draft.title)).toHaveCount(0)
    await expect(row(page, otherClient.title)).toHaveCount(0)
    await expect(page.getByRole('columnheader', { name: 'Recruiters' })).toHaveCount(0)
    await expect(page.getByLabel('Filter by company')).toHaveCount(0)

    // Direct links to other companies' jobs don't work either.
    await page.goto(`/jobs/${otherClient.id}`)
    await expect(page.getByText('Unable to find this job')).toBeVisible()
  })

  test('vendors see a redacted pipeline and can move candidates through it', async ({ vendorPage: page, adminApi }) => {
    const job = await adminApi.createJob({ companyName: companies.vendor })
    const candidate = await adminApi.createCandidate({ fullName: `Vendor view ${uid()}`, jobId: job.id })

    await page.goto(`/jobs/${job.id}`)
    const card = applicationCard(page, candidate.fullName)
    await expect(card).toBeVisible()
    // Name is plain text (no profile link), and the current employer is hidden.
    await expect(card.getByRole('link', { name: candidate.fullName })).toHaveCount(0)
    await expect(card).not.toContainText('Globex')
    // Staff-only tools are hidden.
    await expect(page.getByRole('button', { name: /Export/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Add candidate' })).toHaveCount(0)
    await expect(card.getByRole('checkbox')).toHaveCount(0)
    await expect(card.getByRole('button', { name: /Remove/ })).toHaveCount(0)

    await card.getByRole('button', { name: 'Screen candidate' }).click()
    const dialog = page.getByRole('dialog', { name: 'Screening decision' })
    await dialog.getByText('Shortlist', { exact: true }).click()
    await dialog.getByRole('button', { name: 'Save decision' }).click()
    await expect(toast(page, 'Candidate shortlisted')).toBeVisible()
    await expect(card).toContainText('Shortlisted')
  })

  test('vendors get no access to candidate profiles', async ({ vendorPage: page, adminApi }) => {
    const candidate = await adminApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}`)
    await expect(page).toHaveURL(/\/$/)
  })
})
