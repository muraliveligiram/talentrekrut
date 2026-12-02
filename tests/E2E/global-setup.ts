import { applyMigrations, dropDatabase, seedRolesAndAdmin } from './support/database'
import { e2eDatabase } from './support/env'

/**
 * Gives every run a clean database: drop, migrate, seed roles and the first admin.
 * The API under test doesn't touch the database until the first request, so this is safe
 * whether Playwright starts the web servers before or after this hook.
 */
export default async function globalSetup() {
  if (process.env.E2E_SKIP_DB_RESET === '1') {
    console.log(`[e2e] Reusing database ${e2eDatabase} (E2E_SKIP_DB_RESET=1).`)
    return
  }
  console.log(`[e2e] Resetting database ${e2eDatabase}…`)
  await dropDatabase()
  applyMigrations()
  await seedRolesAndAdmin()
  console.log('[e2e] Database ready.')
}
