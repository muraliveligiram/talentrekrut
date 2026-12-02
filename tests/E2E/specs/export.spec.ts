import { type Download, type Page } from '@playwright/test'
import readXlsxFile from 'read-excel-file/node'
import { uid } from '../support/api'
import { applicationCard, expect, isoDay, test } from '../support/fixtures'

interface Workbook {
  fileName: string
  candidates: string[]
  included: string
}

/** Reads the downloaded workbook: candidate names from the Candidates sheet and the Summary's "Included" line. */
async function readExport(download: Download): Promise<Workbook> {
  const file = await download.path()
  const [header, ...rows] = await readXlsxFile(file, { sheet: 'Candidates' })
  const nameColumn = header.indexOf('Candidate')
  const candidates = rows
    .map((row) => String(row[nameColumn] ?? ''))
    .filter((name) => name && !name.startsWith('No candidates'))
    .sort()
  const summary = await readXlsxFile(file, { sheet: 'Summary' })
  const included = String(summary.find((row) => row[0] === 'Included')?.[1] ?? '')
  return { fileName: download.suggestedFilename(), candidates, included }
}

async function exportFrom(page: Page, buttonName: string | RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName }).click(),
  ])
  return readExport(download)
}

test.describe('Excel export from the job pipeline', () => {
  let jobId: number
  let jobCode: string
  let names: string[]

  test.beforeEach(async ({ adminApi }) => {
    const suffix = uid()
    const job = await adminApi.createJob({ title: `Export ${suffix}` })
    jobId = job.id
    jobCode = job.jobCode
    names = [`Anita ${suffix}`, `Bharat ${suffix}`, `Chetan ${suffix}`]
    const created = []
    for (const fullName of names) created.push(await adminApi.createCandidate({ fullName, jobId }))
    await adminApi.screen(created[1].applications[0].id, true)
    names.sort()
  })

  test('exports every candidate when nothing is selected', async ({ adminPage: page }) => {
    await page.goto(`/jobs/${jobId}`)
    const workbook = await exportFrom(page, 'Export to Excel')

    expect(workbook.fileName).toMatch(/\.xlsx$/)
    expect(workbook.candidates).toEqual(names)
    expect(workbook.included).toBe('All candidates')
  })

  test('names the file after the job code and date', async ({ adminPage: page }) => {
    // Known issue: the API's CORS policy doesn't expose Content-Disposition, so a frontend on another
    // origin (as in this suite) can't read the server's file name and falls back to "job-<id>-candidates.xlsx".
    // Same-origin hosting (the Azure /app setup) is unaffected. Fix: add .WithExposedHeaders("Content-Disposition")
    // to the "Frontend" CORS policy, then remove this annotation.
    test.fail(true, 'CORS does not expose Content-Disposition to cross-origin frontends')
    await page.goto(`/jobs/${jobId}`)
    const workbook = await exportFrom(page, 'Export to Excel')
    expect(workbook.fileName).toMatch(new RegExp(`^${jobCode}-candidates-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`))
  })

  test('exports only the selected candidates', async ({ adminPage: page }) => {
    await page.goto(`/jobs/${jobId}`)
    await applicationCard(page, names[0]).getByRole('checkbox', { name: `Select ${names[0]}` }).check()
    await applicationCard(page, names[2]).getByRole('checkbox', { name: `Select ${names[2]}` }).check()
    await expect(page.getByText('2 selected')).toBeVisible()

    const workbook = await exportFrom(page, 'Export selected (2)')
    expect(workbook.candidates).toEqual([names[0], names[2]])
    expect(workbook.included).toBe('2 selected candidates')
  })

  test('select all, then clear, goes back to exporting everything', async ({ adminPage: page }) => {
    await page.goto(`/jobs/${jobId}`)
    await page.getByRole('checkbox', { name: 'Select all shown' }).check()
    await expect(page.getByRole('button', { name: 'Export selected (3)' })).toBeVisible()
    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Export to Excel' })).toBeVisible()
  })

  test('exports what the stage filter shows', async ({ adminPage: page }) => {
    await page.goto(`/jobs/${jobId}`)
    await page.getByRole('group', { name: 'Filter by stage' }).getByRole('button', { name: /^Shortlisted/ }).click()

    const workbook = await exportFrom(page, 'Export 1 shown')
    expect(workbook.candidates).toHaveLength(1)
    expect(workbook.included).toBe('Stage: Shortlisted')
  })

  test('filters by profile created date and exports that range', async ({ adminPage: page }) => {
    await page.goto(`/jobs/${jobId}`)
    await page.getByLabel('Profile created from').fill(isoDay(1))
    await expect(page.getByText('No candidates match these filters.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export 0 shown' })).toBeDisabled()

    await page.getByLabel('Profile created from').fill(isoDay(-1))
    await page.getByLabel('To', { exact: true }).fill(isoDay(0))
    for (const name of names) await expect(applicationCard(page, name)).toBeVisible()

    const workbook = await exportFrom(page, 'Export 3 shown')
    expect(workbook.candidates).toEqual(names)
    expect(workbook.included).toMatch(/^Profiles created .+ to .+$/)
  })

  test('rejects an end date before the start date', async ({ adminPage: page }) => {
    await page.goto(`/jobs/${jobId}`)
    await page.getByLabel('Profile created from').fill(isoDay(0))
    await page.getByLabel('To', { exact: true }).fill(isoDay(-3))
    await expect(page.getByRole('alert')).toHaveText('The start date must be on or before the end date.')
    await page.getByRole('button', { name: 'Clear dates' }).click()
    await expect(page.getByRole('button', { name: 'Export to Excel' })).toBeEnabled()
  })
})
