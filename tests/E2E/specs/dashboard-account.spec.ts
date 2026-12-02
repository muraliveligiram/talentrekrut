import { Api, uid } from '../support/api'
import { accounts } from '../support/env'
import { expect, signIn, test, toast } from '../support/fixtures'

test.describe('Dashboard', () => {
  test('admins see job counts, outcomes and recruiter activity', async ({ adminPage: page, recruiterApi, adminApi }) => {
    // The recruiter selects someone, so they show up in the activity card.
    const job = await adminApi.createJob({ assignRecruiter: true })
    const candidate = await recruiterApi.createCandidate({ jobId: job.id })
    await recruiterApi.selectCandidate(candidate.applications[0].id)

    await page.reload()
    await expect(page.getByRole('heading', { name: /Welcome back, Asha/ })).toBeVisible()
    for (const label of ['Open jobs', 'Active candidates', 'Interviews this week', 'Selected']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
    }
    await expect(page.getByText('Profile outcomes')).toBeVisible()
    await expect(page.getByText('Recruiter activity')).toBeVisible()
    await expect(page.getByText(accounts.recruiter.fullName).first()).toBeVisible()
    await expect(page.getByText('Recent jobs')).toBeVisible()
  })

  test('stat cards link to the jobs list', async ({ adminPage: page }) => {
    await page.getByRole('link', { name: /Open jobs/ }).click()
    await expect(page).toHaveURL(/\/jobs$/)
  })

  test('vendors get a dashboard without staff analytics', async ({ vendorPage: page }) => {
    await expect(page.getByRole('heading', { name: /Welcome back, Vikram/ })).toBeVisible()
    for (const label of ['Open jobs', 'On hold', 'Closed']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
    }
    await expect(page.getByText('Active candidates')).toHaveCount(0)
    await expect(page.getByText('Recruiter activity')).toHaveCount(0)
  })
})

test.describe('Account', () => {
  test('changes your own password', async ({ page, adminApi }) => {
    const user = await adminApi.createUser({ fullName: `Account ${uid()}` })
    await signIn(page, { email: user.email, password: user.password }, '/account')
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()

    await page.getByLabel(/^Current password/).fill(user.password)
    await page.getByLabel(/^New password/).fill('Changed-Pass-456')
    await page.getByLabel(/^Confirm new password/).fill('Changed-Pass-456')
    await page.getByRole('button', { name: 'Update password' }).click()

    await expect(toast(page, 'Password updated')).toBeVisible()
    expect(await Api.loginStatus(user.email, 'Changed-Pass-456')).toBe(200)
    expect(await Api.loginStatus(user.email, user.password)).toBe(401)
  })

  test('validates the new password', async ({ page, adminApi }) => {
    const user = await adminApi.createUser()
    await signIn(page, { email: user.email, password: user.password }, '/account')
    await page.getByLabel(/^Current password/).fill(user.password)
    await page.getByLabel(/^New password/).fill('Changed-Pass-456')
    await page.getByLabel(/^Confirm new password/).fill('Different-Pass-789')
    await page.getByRole('button', { name: 'Update password' }).click()
    await expect(page.getByLabel(/^Confirm new password/)).toHaveAttribute('aria-invalid', 'true')
  })

  test('rejects a wrong current password', async ({ page, adminApi }) => {
    const user = await adminApi.createUser()
    await signIn(page, { email: user.email, password: user.password }, '/account')
    await page.getByLabel(/^Current password/).fill('Wrong-Current-1')
    await page.getByLabel(/^New password/).fill('Changed-Pass-456')
    await page.getByLabel(/^Confirm new password/).fill('Changed-Pass-456')
    await page.getByRole('button', { name: 'Update password' }).click()
    await expect(page.getByRole('alert').or(page.getByText(/current password/i).nth(1))).toBeVisible()
    expect(await Api.loginStatus(user.email, user.password)).toBe(200)
  })

  test('the account menu opens the account page', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('menuitem', { name: /Account|Change password/ }).first().click()
    await expect(page).toHaveURL(/\/account$/)
  })
})
