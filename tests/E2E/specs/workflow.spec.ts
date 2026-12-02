import { type Locator, type Page } from '@playwright/test'
import { uid } from '../support/api'
import { applicationCard, expect, isoDay, localDateTime, test, toast } from '../support/fixtures'

/** Opens a workflow dialog from a candidate's card and returns it. */
async function openStep(page: Page, card: Locator, button: string | RegExp, dialogTitle: string | RegExp) {
  await card.getByRole('button', { name: button }).click()
  const dialog = page.getByRole('dialog', { name: dialogTitle })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Picks one of the large radio "choice cards" in a workflow dialog. */
async function choose(dialog: Locator, label: string) {
  await dialog.getByText(label, { exact: true }).click()
}

test.describe('Hiring workflow on the job pipeline', () => {
  test('takes a candidate through every round to joined', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob({ rounds: ['Coding', 'Face to face'] })
    const candidate = await adminApi.createCandidate({ fullName: `Journey ${uid()}`, jobId: job.id })
    await page.goto(`/jobs/${job.id}`)
    const card = applicationCard(page, candidate.fullName)
    await expect(card).toContainText('Screening')

    // Screening → Shortlisted
    let dialog = await openStep(page, card, 'Screen candidate', 'Screening decision')
    await choose(dialog, 'Shortlist')
    await dialog.getByLabel('Notes').fill('Good fit.')
    await dialog.getByRole('button', { name: 'Save decision' }).click()
    await expect(toast(page, 'Candidate shortlisted')).toBeVisible()
    await expect(card).toContainText('Shortlisted')

    // Round 1: schedule, then clear it
    dialog = await openStep(page, card, /Schedule round 1 · Coding/i, 'Schedule round 1 · Coding')
    await dialog.getByLabel(/^Interview date and time/).fill(localDateTime(2))
    await dialog.getByRole('button', { name: 'Schedule interview' }).click()
    await expect(toast(page, 'Interview scheduled')).toBeVisible()

    dialog = await openStep(page, card, 'Reschedule', 'Reschedule round 1 · Coding')
    await dialog.getByLabel(/^Interview date and time/).fill(localDateTime(3))
    await dialog.getByRole('button', { name: 'Reschedule' }).click()
    await expect(toast(page, 'Interview rescheduled')).toBeVisible()

    dialog = await openStep(page, card, 'Record result', 'Result of round 1 · Coding')
    await choose(dialog, 'Cleared')
    await dialog.getByRole('button', { name: 'Save result' }).click()
    await expect(toast(page, 'Round cleared')).toBeVisible()

    // Round 2 (final): clearing it selects the candidate
    dialog = await openStep(page, card, /Schedule round 2 · Face to face/i, 'Schedule round 2 · Face to face')
    await dialog.getByLabel(/^Interview date and time/).fill(localDateTime(4))
    await dialog.getByRole('button', { name: 'Schedule interview' }).click()
    await expect(toast(page, 'Interview scheduled')).toBeVisible()

    dialog = await openStep(page, card, 'Record result', 'Result of round 2 · Face to face')
    await expect(dialog.getByText('Final round: the candidate will be marked Selected.')).toBeVisible()
    await choose(dialog, 'Cleared')
    await dialog.getByRole('button', { name: 'Save result' }).click()
    await expect(toast(page, 'Candidate selected')).toBeVisible()
    await expect(card).toContainText('Selected')

    // Date of joining, then joined
    dialog = await openStep(page, card, 'Set date of joining', 'Set date of joining')
    await dialog.getByLabel(/^Date of joining/).fill(isoDay(30))
    await dialog.getByRole('button', { name: 'Save date' }).click()
    await expect(toast(page, 'Date of joining saved')).toBeVisible()

    dialog = await openStep(page, card, 'Record joining', 'Did the candidate join?')
    await choose(dialog, 'Joined')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(toast(page, 'Marked as joined')).toBeVisible()
    await expect(card).toContainText('Joined')
    await expect(card.getByRole('button', { name: /Schedule|Record|Screen/ })).toHaveCount(0)

    // The timeline records every step.
    await card.getByText(/^Timeline/).click()
    await expect(card).toContainText('Submitted for screening')
    await expect(card).toContainText('Coding rescheduled')
    await expect(card).toContainText('Coding cleared')
    await expect(card).toContainText('Face to face cleared · Selected')
  })

  test('marks a candidate as not shortlisted with reasons', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const candidate = await adminApi.createCandidate({ fullName: `Screened out ${uid()}`, jobId: job.id })
    await page.goto(`/jobs/${job.id}`)
    const card = applicationCard(page, candidate.fullName)

    const dialog = await openStep(page, card, 'Screen candidate', 'Screening decision')
    await choose(dialog, 'Not shortlisted')
    await dialog.getByRole('checkbox', { name: 'CTC expectation too high' }).check()
    await dialog.getByRole('button', { name: 'Save decision' }).click()

    await expect(toast(page, 'Marked as not shortlisted')).toBeVisible()
    await expect(card).toContainText('Not shortlisted')
    await expect(card).toContainText('CTC expectation too high')
  })

  test('rejecting after an interview requires a reason', async ({ recruiterPage: page, adminApi }) => {
    const job = await adminApi.createJob({ assignRecruiter: true })
    const candidate = await adminApi.createCandidate({ fullName: `Rejected ${uid()}`, jobId: job.id })
    const applicationId = candidate.applications[0].id
    await adminApi.screen(applicationId, true)
    await adminApi.scheduleInterview(applicationId)

    await page.goto(`/jobs/${job.id}`)
    const card = applicationCard(page, candidate.fullName)
    const dialog = await openStep(page, card, 'Record result', /^Result of round 1/)
    await choose(dialog, 'Not cleared')
    await dialog.getByRole('button', { name: 'Save result' }).click()
    await expect(dialog.getByText(/Select at least one (rejection )?reason/)).toBeVisible()

    await dialog.getByRole('checkbox', { name: 'Skill mismatch' }).check()
    await dialog.getByLabel('Interview feedback').fill('Struggled with system design.')
    await dialog.getByRole('button', { name: 'Save result' }).click()
    await expect(toast(page, 'Candidate rejected')).toBeVisible()
    await expect(card).toContainText('Rejected')
    await expect(card).toContainText('Skill mismatch')
  })

  test('records that a selected candidate did not join', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const candidate = await adminApi.createCandidate({ fullName: `No show ${uid()}`, jobId: job.id })
    await adminApi.selectCandidate(candidate.applications[0].id)

    await page.goto(`/jobs/${job.id}`)
    const card = applicationCard(page, candidate.fullName)
    let dialog = await openStep(page, card, 'Set date of joining', 'Set date of joining')
    await dialog.getByLabel(/^Date of joining/).fill(isoDay(14))
    await dialog.getByRole('button', { name: 'Save date' }).click()
    await expect(toast(page, 'Date of joining saved')).toBeVisible()

    dialog = await openStep(page, card, 'Record joining', 'Did the candidate join?')
    await choose(dialog, 'Did not join')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog.getByText(/Select at least one (rejection )?reason/)).toBeVisible()
    await dialog.getByRole('checkbox', { name: 'Accepted another offer' }).check()
    await dialog.getByRole('button', { name: 'Save' }).click()

    await expect(toast(page, 'Marked as not joined')).toBeVisible()
    await expect(card).toContainText('Did not join')
    await expect(card).toContainText('Accepted another offer')
  })

  test('filters the pipeline by stage', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const first = await adminApi.createCandidate({ fullName: `Alpha ${uid()}`, jobId: job.id })
    const second = await adminApi.createCandidate({ fullName: `Beta ${uid()}`, jobId: job.id })
    await adminApi.screen(second.applications[0].id, true)

    await page.goto(`/jobs/${job.id}`)
    const stages = page.getByRole('group', { name: 'Filter by stage' })
    await expect(stages.getByRole('button', { name: /^All/ })).toContainText('2')
    await stages.getByRole('button', { name: /^Shortlisted/ }).click()
    await expect(applicationCard(page, second.fullName)).toBeVisible()
    await expect(applicationCard(page, first.fullName)).toHaveCount(0)
  })

  test('admins remove a candidate from a job', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const candidate = await adminApi.createCandidate({ fullName: `Remove ${uid()}`, jobId: job.id })
    await page.goto(`/jobs/${job.id}`)
    const card = applicationCard(page, candidate.fullName)

    await card.getByRole('button', { name: `Remove ${candidate.fullName} from ${job.title}` }).click()
    await page.getByRole('dialog', { name: 'Remove candidate from this job?' }).getByRole('button', { name: 'Remove from job' }).click()
    await expect(toast(page, 'Removed from job')).toBeVisible()
    await expect(card).toHaveCount(0)
  })

  test('closed jobs warn about candidates still in progress', async ({ adminPage: page, adminApi }) => {
    const job = await adminApi.createJob()
    const candidate = await adminApi.createCandidate({ fullName: `Stranded ${uid()}`, jobId: job.id })
    await adminApi.patch(`/api/jobs/${job.id}/status`, { status: 'Closed' })

    await page.goto(`/candidates/${candidate.id}`)
    const card = applicationCard(page, job.title)
    await expect(card).toContainText('Closed')
  })
})
