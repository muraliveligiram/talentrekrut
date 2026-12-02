import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Repository root, resolved from this file so the suite runs from any working directory. */
export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const apiProject = path.join(repoRoot, 'Src/Presentation/API')
export const webappDir = path.join(repoRoot, 'Src/Presentation/Webapp')
export const repositoryProject = path.join(repoRoot, 'Src/Infrastructure/Repository')

// Dedicated ports, so the suite never collides with a dev API (5101) or Vite (5173) already running.
export const apiPort = Number(process.env.E2E_API_PORT ?? 5288)
export const webPort = Number(process.env.E2E_WEB_PORT ?? 5274)
export const apiUrl = `http://localhost:${apiPort}`
export const webUrl = `http://localhost:${webPort}`

/** The database the suite owns. It is dropped and recreated on every run, so never point this at real data. */
export const e2eDatabase = process.env.E2E_DATABASE ?? 'TalentPoolE2E'

/** Test-only signing key; tokens issued in a run are useless anywhere else. */
export const jwtSigningKey = 'e2e-only-signing-key-0123456789-abcdefghijklmnopqrstuvwxyz'

/** Accounts seeded by global setup. Passwords are throwaway values for the throwaway database. */
export const accounts = {
  admin: { email: 'admin@e2e.test', password: 'E2e-Admin-Pass-1', fullName: 'Asha Admin' },
  recruiter: { email: 'recruiter@e2e.test', password: 'E2e-Recruiter-Pass-1', fullName: 'Ravi Recruiter' },
  vendor: { email: 'vendor@e2e.test', password: 'E2e-Vendor-Pass-1', fullName: 'Vikram Vendor' },
} as const

export type Role = keyof typeof accounts

/** Companies created by the seed step: staff jobs go to the first, the vendor belongs to the second. */
export const companies = {
  client: 'Acme Corp',
  vendor: 'Vendorlink Pvt Ltd',
} as const

/**
 * SQL Server connection string for the E2E database.
 * Uses E2E_SQL_CONNECTION when set; otherwise takes the server and credentials from the API's
 * user-secrets (the developer's local SQL Server) and swaps in the E2E database name.
 * The value is never logged.
 */
export function e2eConnectionString(): string {
  const base = process.env.E2E_SQL_CONNECTION ?? connectionFromUserSecrets()
  if (!base) {
    throw new Error(
      'No SQL Server connection found. Set E2E_SQL_CONNECTION (e.g. "Server=localhost,1433;User Id=sa;Password=...;' +
        'TrustServerCertificate=True") or configure ConnectionStrings:DefaultConnection in the API user-secrets.',
    )
  }
  return withDatabase(base, e2eDatabase)
}

/** Replaces (or adds) the Database / Initial Catalog part of a connection string. */
export function withDatabase(connectionString: string, database: string): string {
  const parts = connectionString
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part && !/^(database|initial catalog)\s*=/i.test(part))
  return [...parts, `Database=${database}`].join(';') + ';'
}

let cachedSecret: string | undefined
function connectionFromUserSecrets(): string | undefined {
  if (cachedSecret !== undefined) return cachedSecret || undefined
  try {
    const output = execFileSync('dotnet', ['user-secrets', 'list', '--json', '--project', apiProject], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    const json = output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1)
    cachedSecret = (JSON.parse(json) as Record<string, string>)['ConnectionStrings:DefaultConnection'] ?? ''
  } catch {
    cachedSecret = ''
  }
  return cachedSecret || undefined
}
