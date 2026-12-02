import { execFileSync } from 'node:child_process'
import sql from 'mssql'
import { accounts, e2eConnectionString, e2eDatabase, repoRoot, repositoryProject, apiProject, withDatabase } from './env'
import { hashPassword } from './passwordHash'

const ROLES = ['Admin', 'Recruiter', 'Vendor'] as const

async function withConnection<T>(connectionString: string, action: (pool: sql.ConnectionPool) => Promise<T>) {
  const pool = await new sql.ConnectionPool(connectionString).connect()
  try {
    return await action(pool)
  } finally {
    await pool.close()
  }
}

/** Drops the E2E database if it exists. Refuses any name that doesn't look like a test database. */
export async function dropDatabase() {
  if (!/e2e|test/i.test(e2eDatabase)) {
    throw new Error(`Refusing to drop "${e2eDatabase}": the E2E database name must contain "e2e" or "test".`)
  }
  await withConnection(withDatabase(e2eConnectionString(), 'master'), async (pool) => {
    await pool.request().batch(`
      IF DB_ID(N'${e2eDatabase}') IS NOT NULL
      BEGIN
        ALTER DATABASE [${e2eDatabase}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
        DROP DATABASE [${e2eDatabase}];
      END`)
  })
}

/** Creates the schema with the project's EF Core migrations (the same ones production uses). */
export function applyMigrations() {
  const env = { ...process.env, ConnectionStrings__DefaultConnection: e2eConnectionString() }
  execFileSync('dotnet', ['tool', 'restore'], { cwd: repoRoot, env, stdio: 'ignore' })
  execFileSync(
    'dotnet',
    ['ef', 'database', 'update', '--project', repositoryProject, '--startup-project', apiProject],
    { cwd: repoRoot, env, stdio: ['ignore', 'ignore', 'inherit'] },
  )
}

/**
 * Seeds the roles and the first administrator, mirroring the API's DatabaseInitializer.
 * Everything else is created through the API, the way users would.
 */
export async function seedRolesAndAdmin() {
  await withConnection(e2eConnectionString(), async (pool) => {
    const now = new Date()
    for (const role of ROLES) {
      await pool
        .request()
        .input('name', sql.NVarChar, role)
        .input('now', sql.DateTimeOffset, now)
        .query('INSERT INTO Roles (Name, CreatedAt, IsDeleted) VALUES (@name, @now, 0)')
    }

    const { email, password, fullName } = accounts.admin
    const user = await pool
      .request()
      .input('email', sql.NVarChar, email)
      .input('normalized', sql.NVarChar, email.toUpperCase())
      .input('fullName', sql.NVarChar, fullName)
      .input('hash', sql.NVarChar, hashPassword(password))
      .input('now', sql.DateTimeOffset, now)
      .query<{ Id: number }>(`
        INSERT INTO Users (Email, NormalizedEmail, FullName, PasswordHash, IsActive, IsDeleted, CreatedAt)
        OUTPUT INSERTED.Id
        VALUES (@email, @normalized, @fullName, @hash, 1, 0, @now)`)

    await pool
      .request()
      .input('userId', sql.BigInt, user.recordset[0].Id)
      .input('now', sql.DateTimeOffset, now)
      .query(`
        INSERT INTO UserRoles (UserId, RoleId, CreatedAt, IsDeleted)
        SELECT @userId, Id, @now, 0 FROM Roles WHERE Name = 'Admin'`)
  })
}
