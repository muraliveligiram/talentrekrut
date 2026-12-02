import { expect, test } from '../support/fixtures'

const navLinks = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link')

test.describe('Role-based navigation and access', () => {
  test('admins see every area', async ({ adminPage: page }) => {
    await expect(navLinks(page)).toHaveText(['Dashboard', 'Jobs', 'Candidates', 'Companies', 'Skill library', 'Users'])
  })

  test('recruiters see jobs, candidates and skills, but not companies or users', async ({ recruiterPage: page }) => {
    await expect(navLinks(page)).toHaveText(['Dashboard', 'Jobs', 'Candidates', 'Skill library'])

    for (const path of ['/users', '/companies', '/companies/new', '/jobs/new']) {
      await page.goto(path)
      await expect(page, `${path} should redirect home`).toHaveURL(/\/$/)
    }
  })

  test('vendors only see jobs', async ({ vendorPage: page }) => {
    await expect(navLinks(page)).toHaveText(['Dashboard', 'Jobs'])

    for (const path of ['/candidates', '/candidates/new', '/skills', '/users', '/companies']) {
      await page.goto(path)
      await expect(page, `${path} should redirect home`).toHaveURL(/\/$/)
    }
  })

  test('unknown routes go home', async ({ adminPage: page }) => {
    await page.goto('/does-not-exist')
    await expect(page).toHaveURL(/\/$/)
  })
})
