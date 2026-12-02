import { Api, uid } from '../support/api'
import { companies } from '../support/env'
import { expect, row, test, toast } from '../support/fixtures'

test.describe('User management (admin)', () => {
  test.beforeEach(async ({ adminPage: page }) => {
    await page.goto('/users')
    await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible()
  })

  test('invites a recruiter who can then sign in', async ({ adminPage: page }) => {
    const suffix = uid()
    const email = `new.recruiter.${suffix}@e2e.test`
    const password = 'Recruit-Pass-123'

    await page.getByRole('button', { name: 'Invite user' }).click()
    const dialog = page.getByRole('dialog', { name: 'Invite user' })
    await dialog.getByLabel('Full name').fill(`Neha ${suffix}`)
    await dialog.getByLabel('Email').fill(email)
    await dialog.getByLabel(/^Initial password/).fill(password)
    await dialog.getByRole('checkbox', { name: /^Recruiter/ }).check()
    await dialog.getByRole('button', { name: 'Create user' }).click()

    await expect(toast(page, 'User created')).toBeVisible()
    await expect(dialog).toBeHidden()
    await page.getByLabel('Search users').fill(suffix)
    await expect(row(page, email)).toContainText('Recruiter')
    expect(await Api.loginStatus(email, password)).toBe(200)
  })

  test('requires roles and a valid email', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Invite user' }).click()
    const dialog = page.getByRole('dialog', { name: 'Invite user' })
    await dialog.getByLabel('Full name').fill('No Role')
    await dialog.getByLabel('Email').fill('not-an-email')
    await dialog.getByRole('button', { name: 'Generate a strong password' }).click()
    // Recruiter is ticked by default for new users.
    await expect(dialog.getByRole('checkbox', { name: /^Recruiter/ })).toBeChecked()
    await dialog.getByRole('checkbox', { name: /^Recruiter/ }).uncheck()
    await dialog.getByRole('button', { name: 'Create user' }).click()

    await expect(dialog.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByText('Select at least one role.')).toBeVisible()
    await expect(dialog).toBeVisible()
  })

  test('a vendor must belong to a company', async ({ adminPage: page }) => {
    const suffix = uid()
    await page.getByRole('button', { name: 'Invite user' }).click()
    const dialog = page.getByRole('dialog', { name: 'Invite user' })
    await dialog.getByLabel('Full name').fill(`Vendor ${suffix}`)
    await dialog.getByLabel('Email').fill(`vendor.${suffix}@e2e.test`)
    await dialog.getByRole('button', { name: 'Generate a strong password' }).click()
    await dialog.getByRole('checkbox', { name: /^Vendor/ }).check()
    await dialog.getByRole('button', { name: 'Create user' }).click()
    await expect(dialog.getByText('Select the company this vendor belongs to.')).toBeVisible()

    await dialog.getByLabel(/^Company/).selectOption({ label: companies.vendor })
    await dialog.getByRole('button', { name: 'Create user' }).click()
    await expect(toast(page, 'User created')).toBeVisible()
    await page.getByLabel('Search users').fill(suffix)
    await expect(row(page, `vendor.${suffix}@e2e.test`)).toContainText('Vendor')
  })

  test('picking Vendor clears staff roles', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Invite user' }).click()
    const dialog = page.getByRole('dialog', { name: 'Invite user' })
    await dialog.getByRole('checkbox', { name: /^Recruiter/ }).check()
    await dialog.getByRole('checkbox', { name: /^Vendor/ }).check()
    await expect(dialog.getByRole('checkbox', { name: /^Recruiter/ })).not.toBeChecked()
    await expect(dialog.getByLabel(/^Company/)).toBeVisible()
  })

  test('edits a user', async ({ adminPage: page, adminApi }) => {
    const user = await adminApi.createUser({ fullName: `Edit Me ${uid()}` })
    await page.getByLabel('Search users').fill(user.email)
    await row(page, user.email).getByRole('button', { name: `Actions for ${user.fullName}` }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()

    const dialog = page.getByRole('dialog', { name: 'Edit user' })
    await dialog.getByLabel('Full name').fill(`${user.fullName} Updated`)
    await dialog.getByRole('checkbox', { name: /^Admin/ }).check()
    await dialog.getByRole('button', { name: 'Save changes' }).click()

    await expect(toast(page, 'User updated')).toBeVisible()
    await expect(row(page, user.email)).toContainText(`${user.fullName} Updated`)
    await expect(row(page, user.email)).toContainText('Admin')
  })

  test('resets a password', async ({ adminPage: page, adminApi }) => {
    const user = await adminApi.createUser()
    await page.getByLabel('Search users').fill(user.email)
    await row(page, user.email).getByRole('button', { name: `Actions for ${user.fullName}` }).click()
    await page.getByRole('menuitem', { name: 'Reset password' }).click()

    const dialog = page.getByRole('dialog', { name: 'Reset password' })
    await dialog.getByLabel(/^New password/).fill('Brand-New-Pass-1')
    await dialog.getByRole('button', { name: 'Reset password' }).click()

    await expect(toast(page, 'Password reset')).toBeVisible()
    expect(await Api.loginStatus(user.email, user.password)).toBe(401)
    expect(await Api.loginStatus(user.email, 'Brand-New-Pass-1')).toBe(200)
  })

  test('deactivates and reactivates a user', async ({ adminPage: page, adminApi }) => {
    const user = await adminApi.createUser()
    await page.getByLabel('Search users').fill(user.email)
    const userRow = row(page, user.email)

    await userRow.getByRole('button', { name: `Actions for ${user.fullName}` }).click()
    await page.getByRole('menuitem', { name: 'Deactivate' }).click()
    await page.getByRole('dialog', { name: 'Deactivate user?' }).getByRole('button', { name: 'Deactivate' }).click()
    await expect(toast(page, 'User deactivated')).toBeVisible()
    await expect(userRow).toContainText('Inactive')
    expect(await Api.loginStatus(user.email, user.password)).toBe(401)

    await userRow.getByRole('button', { name: `Actions for ${user.fullName}` }).click()
    await page.getByRole('menuitem', { name: 'Activate' }).click()
    await page.getByRole('dialog', { name: 'Activate user?' }).getByRole('button', { name: 'Activate' }).click()
    await expect(toast(page, 'User activated')).toBeVisible()
    expect(await Api.loginStatus(user.email, user.password)).toBe(200)
  })

  test('filters by role', async ({ adminPage: page }) => {
    await page.getByLabel('Filter by role').selectOption('Vendor')
    await expect(row(page, 'vendor@e2e.test')).toBeVisible()
    await expect(row(page, 'recruiter@e2e.test')).toHaveCount(0)
  })
})
