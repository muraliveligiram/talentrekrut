import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { Api } from './api'
import { accounts, type Role } from './env'

/** Where the web app keeps the access token (see Webapp/src/features/auth/tokenStore.ts). */
const TOKEN_KEY = 'rekrutms.accessToken'

/**
 * Signs a page in without going through the login form: gets a token from the API and puts it
 * in sessionStorage before the app boots. The login form itself is covered in auth.spec.ts.
 */
export async function signIn(page: Page, who: Role | { email: string; password: string }, path = '/') {
  const credentials = typeof who === 'string' ? accounts[who] : who
  const api = await Api.login(credentials.email, credentials.password)
  const token = api.token
  await api.dispose()
  await page.addInitScript(
    ([key, value]) => {
      if (!window.sessionStorage.getItem(key)) window.sessionStorage.setItem(key, value)
    },
    [TOKEN_KEY, token] as const,
  )
  await page.goto(path)
}

/**
 * The toast that sonner shows for a successful or failed action. The newest matching one, since
 * repeated actions stack identical toasts; tests follow up by checking the resulting page state.
 */
export function toast(page: Page, text: string | RegExp): Locator {
  return page.locator('[data-sonner-toast]').filter({ hasText: text }).first()
}

/** A candidate's card in a job pipeline (or a job's card on a candidate page). */
export function applicationCard(page: Page, text: string | RegExp): Locator {
  return page.getByRole('article').filter({ hasText: text })
}

/** A table row containing the text. */
export function row(page: Page, text: string | RegExp): Locator {
  return page.getByRole('row').filter({ hasText: text })
}

/** yyyy-mm-dd for a date offset from today, in the browser's (and test's) local time. */
export function isoDay(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Value for a datetime-local input, `days` from now at 10:30. */
export function localDateTime(days: number) {
  return `${isoDay(days)}T10:30`
}

interface Fixtures {
  /** A page signed in as the seeded admin, starting on the dashboard. */
  adminPage: Page
  /** A page signed in as the seeded recruiter. */
  recruiterPage: Page
  /** A page signed in as the seeded vendor. */
  vendorPage: Page
}

interface WorkerFixtures {
  /** API client signed in as the admin, for arranging data. */
  adminApi: Api
  /** API client signed in as the recruiter. */
  recruiterApi: Api
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  adminApi: [
    async ({}, use) => {
      const api = await Api.as('admin')
      await use(api)
      await api.dispose()
    },
    { scope: 'worker' },
  ],
  recruiterApi: [
    async ({}, use) => {
      const api = await Api.as('recruiter')
      await use(api)
      await api.dispose()
    },
    { scope: 'worker' },
  ],
  adminPage: async ({ page }, use) => {
    await signIn(page, 'admin')
    await use(page)
  },
  recruiterPage: async ({ page }, use) => {
    await signIn(page, 'recruiter')
    await use(page)
  },
  vendorPage: async ({ page }, use) => {
    await signIn(page, 'vendor')
    await use(page)
  },
})

export { expect }
