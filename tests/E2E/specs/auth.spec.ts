import { Api } from '../support/api'
import { accounts } from '../support/env'
import { expect, test } from '../support/fixtures'

test.describe('Sign in and sign out', () => {
  test('sends signed-out visitors to the sign-in page', async ({ page }) => {
    await page.goto('/jobs')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  })

  test('validates the form before calling the API', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  })

  test('rejects a wrong password', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(accounts.admin.email)
    await page.getByLabel('Password', { exact: true }).fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('The email or password is incorrect.')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('signs in, returns to the page that was asked for, and signs out', async ({ page }) => {
    await page.goto('/jobs')
    await expect(page).toHaveURL(/\/login$/)
    await page.getByLabel('Email').fill(accounts.admin.email)
    await page.getByLabel('Password', { exact: true }).fill(accounts.admin.password)
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page).toHaveURL(/\/jobs$/)
    await expect(page.getByRole('heading', { name: 'Jobs', level: 1 })).toBeVisible()

    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)

    // The session is gone: protected pages send you back to sign in.
    await page.goto('/candidates')
    await expect(page).toHaveURL(/\/login$/)
  })

  test('lands on the dashboard after a direct sign-in', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(accounts.recruiter.email)
    await page.getByLabel('Password', { exact: true }).fill(accounts.recruiter.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: /Welcome back, Ravi/ })).toBeVisible()
  })

  test('blocks deactivated users', async ({ adminApi }) => {
    const user = await adminApi.createUser({ roles: ['Recruiter'] })
    expect(await Api.loginStatus(user.email, user.password)).toBe(200)

    await adminApi.put(`/api/users/${user.id}`, {
      fullName: user.fullName,
      email: user.email,
      roles: ['Recruiter'],
      isActive: false,
      companyId: null,
    })
    expect(await Api.loginStatus(user.email, user.password)).toBe(401)
  })
})
