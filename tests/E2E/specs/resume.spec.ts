import { readFile } from 'node:fs/promises'
import { type Page } from '@playwright/test'
import { uid } from '../support/api'
import { expect, row, test, toast } from '../support/fixtures'

/** A file of `size` bytes that starts with a real PDF or DOCX signature, as the API checks. */
function fakeDocument(name: string, sizeKb: number) {
  const buffer = Buffer.alloc(sizeKb * 1024, 0x20)
  const signature = name.endsWith('.pdf') ? Buffer.from('%PDF-1.7\n') : Buffer.from([0x50, 0x4b, 0x03, 0x04])
  signature.copy(buffer)
  const mimeType = name.endsWith('.pdf')
    ? 'application/pdf'
    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  return { name, mimeType, buffer }
}

async function downloadResume(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download resume' }).click(),
  ])
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}

test.describe('Candidate resume', () => {
  test('uploads a resume when adding a candidate, and downloads it again', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const name = `Resume ${uid()}`
    const resume = fakeDocument(`${name} CV.pdf`, 180)

    await page.goto(`/candidates/new?jobId=${job.id}`)
    await page.getByLabel(/^Full name/).fill(name)
    await page.getByLabel(/^Contact number/).fill(`9${Date.now().toString().slice(-9)}`)
    await page.getByLabel(/^Personal email/).fill(`${uid()}@mail.test`)
    await page.getByLabel(/^Current role/).fill('Engineer')
    await page.getByLabel(/^Current company/).fill('Globex')
    await page.getByRole('spinbutton', { name: /^Current CTC/ }).fill('12')
    await page.getByLabel(/^Expected CTC/).fill('16')
    await page.getByLabel('Resume', { exact: true }).setInputFiles(resume)
    await expect(page.getByText('180 KB · uploads when you save')).toBeVisible()
    await page.getByRole('button', { name: 'Add candidate' }).click()

    await expect(toast(page, 'Candidate added')).toBeVisible()
    await expect(page.getByText(resume.name)).toBeVisible()
    await expect(page.getByText('(180 KB)')).toBeVisible()

    const downloaded = await downloadResume(page)
    expect(downloaded.name).toBe(resume.name)
    expect(downloaded.bytes.equals(resume.buffer)).toBe(true)
  })

  test('replaces and removes a resume from the edit page', async ({ adminPage: page, adminApi }) => {
    const candidate = await adminApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}/edit`)
    await expect(page.getByText('choose a file')).toBeVisible()

    // Add one.
    await page.getByLabel('Resume', { exact: true }).setInputFiles(fakeDocument('first.pdf', 20))
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page, 'Candidate updated')).toBeVisible()
    await expect(page.getByText('first.pdf')).toBeVisible()

    // Replace it with a Word document.
    await page.getByRole('link', { name: 'Edit' }).click()
    await expect(page.getByText('first.pdf')).toBeVisible()
    await page.getByLabel('Resume', { exact: true }).setInputFiles(fakeDocument('second.docx', 40))
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page, 'Candidate updated')).toBeVisible()
    await expect(page.getByText('second.docx')).toBeVisible()
    expect((await downloadResume(page)).name).toBe('second.docx')

    // Remove it, with a chance to undo first.
    await page.getByRole('link', { name: 'Edit' }).click()
    await page.getByRole('button', { name: 'Remove resume' }).click()
    await expect(page.getByText('second.docx will be removed when you save.')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await page.getByRole('button', { name: 'Remove resume' }).click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page, 'Candidate updated')).toBeVisible()
    await expect(page.getByText('Not uploaded')).toBeVisible()
  })

  test('downloads a resume from the candidate list', async ({ adminPage: page, adminApi }) => {
    const suffix = uid()
    const withResume = await adminApi.createCandidate({ fullName: `Listed ${suffix} A` })
    const withoutResume = await adminApi.createCandidate({ fullName: `Listed ${suffix} B` })
    const resume = fakeDocument(`Listed ${suffix}.pdf`, 64)
    expect(await adminApi.uploadResumeStatus(withResume.id, resume)).toBe(200)

    await page.goto('/candidates')
    await page.getByLabel('Search candidates').fill(suffix)
    await expect(row(page, withResume.fullName).getByRole('button', { name: /Download resume/ })).toBeVisible()
    await expect(row(page, withoutResume.fullName).getByRole('button', { name: /Download resume/ })).toHaveCount(0)
    await expect(row(page, withoutResume.fullName)).toContainText('No resume')

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      row(page, withResume.fullName).getByRole('button', { name: `Download resume of ${withResume.fullName}` }).click(),
    ])
    expect(download.suggestedFilename()).toBe(resume.name)
    expect((await readFile(await download.path())).equals(resume.buffer)).toBe(true)
  })

  test('refuses files over 1 MB or of the wrong type', async ({ adminPage: page, adminApi }) => {
    const candidate = await adminApi.createCandidate()
    await page.goto(`/candidates/${candidate.id}/edit`)

    await page.getByLabel('Resume', { exact: true }).setInputFiles(fakeDocument('huge.pdf', 1025))
    await expect(page.getByRole('alert')).toContainText('The resume must be 1 MB or smaller.')
    await expect(page.getByText('huge.pdf')).toHaveCount(0)

    await page.getByLabel('Resume', { exact: true }).setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('png') })
    await expect(page.getByRole('alert')).toContainText('PDF or Word')
  })

  test('the API rejects a disguised file even if the browser check is bypassed', async ({ adminApi }) => {
    const candidate = await adminApi.createCandidate()
    const status = await adminApi.uploadResumeStatus(candidate.id, {
      name: 'resume.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('MZ this is not a pdf'),
    })
    expect(status).toBe(400)
  })
})
