import { test as setup } from '@playwright/test'
import { Api } from '../support/api'
import { accounts, companies } from '../support/env'

/**
 * Runs once, before every other spec (see the "setup" project in playwright.config.ts).
 * Creates the shared accounts and companies through the API. Safe to rerun against an existing database.
 */
setup('seed shared companies and accounts', async () => {
  const admin = await Api.as('admin')
  try {
    await admin.ensureCompany(companies.client)
    const vendorCompany = await admin.ensureCompany(companies.vendor)
    await admin.ensureUser({ ...accounts.recruiter, roles: ['Recruiter'] })
    await admin.ensureUser({ ...accounts.vendor, roles: ['Vendor'], companyId: vendorCompany.id })
    await admin.ensureSkills('TypeScript', 'React', 'C#', 'SQL Server')
  } finally {
    await admin.dispose()
  }
})
