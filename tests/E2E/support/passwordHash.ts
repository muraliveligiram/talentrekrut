import { pbkdf2Sync, randomBytes } from 'node:crypto'

/**
 * Produces a hash in ASP.NET Core Identity's PasswordHasher V3 format, which the API verifies:
 * 0x01 | PRF (HMAC-SHA512 = 2) | iteration count | salt length | salt | subkey, all big-endian, base64-encoded.
 * Used only to seed the first admin straight into the E2E database.
 */
export function hashPassword(password: string, iterations = 100_000): string {
  const salt = randomBytes(16)
  const subkey = pbkdf2Sync(password, salt, iterations, 32, 'sha512')
  const header = Buffer.alloc(13)
  header.writeUInt8(0x01, 0)
  header.writeUInt32BE(2, 1)
  header.writeUInt32BE(iterations, 5)
  header.writeUInt32BE(salt.length, 9)
  return Buffer.concat([header, salt, subkey]).toString('base64')
}
