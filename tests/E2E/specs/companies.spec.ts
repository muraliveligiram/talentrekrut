import { uid } from '../support/api'
import { expect, row, test, toast } from '../support/fixtures'

test.describe('Companies (admin)', () => {
  test('creates a company and shows its details', async ({ adminPage: page }) => {
    const name = `Initech ${uid()}`
    await page.goto('/companies')
    await page.getByRole('link', { name: 'Add company' }).first().click()
    await expect(page.getByRole('heading', { name: 'Add company' })).toBeVisible()

    await page.getByLabel(/^Company name/).fill(name)
    await page.getByLabel('Industry').fill('Insurance')
    await page.getByLabel('Website').fill('https://initech.example')
    await page.getByLabel('About').fill('Makes TPS reports.')
    await page.getByLabel('Contact person').fill('Bill Lumbergh')
    await page.getByLabel('Contact email').fill('bill@initech.example')
    await page.getByLabel('Contact phone').fill('+91 98450 00000')
    await page.getByLabel('City').fill('Pune')
    await page.getByLabel('Country').fill('India')
    await page.getByRole('button', { name: 'Save company' }).click()

    await expect(toast(page, 'Company created')).toBeVisible()
    await expect(page).toHaveURL(/\/companies\/\d+$/)
    await expect(page.getByRole('heading', { name })).toBeVisible()
    await expect(page.getByText('Makes TPS reports.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'https://initech.example' })).toBeVisible()
  })

  test('requires a name and a valid website', async ({ adminPage: page }) => {
    await page.goto('/companies/new')
    await page.getByLabel('Website').fill('not a url')
    await page.getByRole('button', { name: 'Save company' }).click()
    await expect(page.getByText('Company name is required.')).toBeVisible()
    await expect(page.getByLabel('Website')).toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL(/\/companies\/new$/)
  })

  test('edits a company from the list', async ({ adminPage: page, adminApi }) => {
    const company = await adminApi.createCompany()
    await page.goto('/companies')
    await page.getByLabel('Search companies').fill(company.name)
    await row(page, company.name).getByRole('button', { name: `Actions for ${company.name}` }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()

    await expect(page.getByRole('heading', { name: 'Edit company' })).toBeVisible()
    await expect(page.getByLabel(/^Company name/)).toHaveValue(company.name)
    await page.getByLabel('Industry').fill('Logistics')
    await page.getByRole('button', { name: 'Save company' }).click()

    await expect(toast(page, 'Company updated')).toBeVisible()
    await expect(page.getByText('Logistics')).toBeVisible()
  })

  test('searches and deletes a company', async ({ adminPage: page, adminApi }) => {
    const company = await adminApi.createCompany(`Delete Me ${uid()}`)
    await page.goto('/companies')
    await page.getByLabel('Search companies').fill(company.name)
    await expect(page.getByRole('row')).toHaveCount(2)

    await row(page, company.name).getByRole('button', { name: `Actions for ${company.name}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('dialog', { name: 'Delete company?' }).getByRole('button', { name: 'Delete company' }).click()

    await expect(toast(page, 'Company deleted')).toBeVisible()
    await expect(row(page, company.name)).toHaveCount(0)
  })

  test('cannot delete a company with active jobs', async ({ adminPage: page, adminApi }) => {
    const company = await adminApi.createCompany(`Busy ${uid()}`)
    await adminApi.createJob({ companyName: company.name, status: 'Open' })
    await page.goto('/companies')
    await page.getByLabel('Search companies').fill(company.name)
    await row(page, company.name).getByRole('button', { name: `Actions for ${company.name}` }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete company?' })
    await dialog.getByRole('button', { name: 'Delete company' }).click()

    await expect(dialog.getByRole('alert')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(row(page, company.name)).toHaveCount(1)
  })
})
