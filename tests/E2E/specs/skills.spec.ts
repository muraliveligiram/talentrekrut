import { uid } from '../support/api'
import { expect, row, test, toast } from '../support/fixtures'

test.describe('Skill library', () => {
  test('admins add several skills at once', async ({ adminPage: page }) => {
    const suffix = uid()
    const names = [`Kafka ${suffix}`, `GraphQL ${suffix}`]
    await page.goto('/skills')
    await expect(page.getByRole('heading', { name: 'Skill library' })).toBeVisible()
    await page.getByRole('button', { name: 'Add skills' }).first().click()

    const dialog = page.getByRole('dialog', { name: 'Add skills' })
    await dialog.getByLabel(/^Skill names/).fill(names.join(', '))
    await expect(dialog.getByLabel('Skills to add')).toContainText(names[0])
    await dialog.getByRole('button', { name: 'Add 2 skills' }).click()

    await expect(toast(page, 'Added 2 skills')).toBeVisible()
    await page.getByLabel('Search skills').fill(suffix)
    for (const name of names) await expect(row(page, name)).toBeVisible()
  })

  test('says so when every skill already exists', async ({ adminPage: page, adminApi }) => {
    const name = `Existing ${uid()}`
    await adminApi.ensureSkills(name)
    await page.goto('/skills')
    await page.getByRole('button', { name: 'Add skills' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add skills' })
    await dialog.getByLabel(/^Skill names/).fill(name)
    await dialog.getByRole('button', { name: 'Add skill' }).click()
    await expect(toast(page, 'All of these skills are already in the library.')).toBeVisible()
  })

  test('admins rename a skill', async ({ adminPage: page, adminApi }) => {
    const name = `Rename ${uid()}`
    await adminApi.ensureSkills(name)
    await page.goto('/skills')
    await page.getByLabel('Search skills').fill(name)
    await page.getByRole('button', { name: `Edit ${name}` }).click()

    const dialog = page.getByRole('dialog', { name: 'Edit skill' })
    await dialog.getByLabel(/^Name/).fill(`${name} v2`)
    await dialog.getByRole('button', { name: 'Save changes' }).click()

    await expect(toast(page, 'Skill updated')).toBeVisible()
    await page.getByLabel('Search skills').fill(`${name} v2`)
    await expect(row(page, `${name} v2`)).toBeVisible()
  })

  test('recruiters can add skills too', async ({ recruiterPage: page }) => {
    const name = `Recruiter skill ${uid()}`
    await page.goto('/skills')
    await page.getByRole('button', { name: 'Add skills' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Add skills' })
    await dialog.getByLabel(/^Skill names/).fill(name)
    await dialog.getByRole('button', { name: 'Add skill' }).click()
    await expect(toast(page, 'Added 1 skill')).toBeVisible()
  })
})
