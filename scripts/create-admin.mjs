// Provisions an administrator. This is the only way to create users; the app has no sign-up page.
//
// Usage (PowerShell):
//   $env:ADMIN_PASSWORD = '...'; npm run admin:create -- --username administrator --name "ADMINISTRATOR"
//   Remove-Item Env:ADMIN_PASSWORD
// Options:
//   --username <u>   login name (stored lowercase; login is case-insensitive)
//   --name <n>       display name
//   --email <e>      optional
//   --allow-weak     accept a password that fails the strength policy
//
// Crypto must match src/lib/vault.ts exactly (PBKDF2-SHA256, AES-256-GCM, same formats).
import { Pool } from '@neondatabase/serverless'

const args = process.argv.slice(2)
const arg = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined }
const username = (arg('username') ?? '').trim().toLowerCase()
const displayName = (arg('name') ?? '').trim()
const email = (arg('email') ?? '').trim() || null
const password = process.env.ADMIN_PASSWORD ?? ''
const url = process.env.DATABASE_URL || process.env.VITE_DATABASE_URL

const fail = (m) => { console.error('✗ ' + m); process.exit(1) }
if (!url) fail('Set DATABASE_URL or VITE_DATABASE_URL in .env')
if (!/^[a-z0-9._-]{3,64}$/.test(username)) fail('--username: 3–64 letters, digits, dot, dash or underscore')
if (!displayName) fail('--name is required')
if (!password) fail('Set the ADMIN_PASSWORD environment variable (kept out of shell arguments)')

const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length
const weak = password.length < 12 || classes < 3
if (weak && !args.includes('--allow-weak')) fail('Password needs 12+ characters and three of: lowercase, uppercase, digits, symbols (or pass --allow-weak)')

const { subtle } = globalThis.crypto
const enc = new TextEncoder()
const b64 = (b) => Buffer.from(b instanceof ArrayBuffer ? new Uint8Array(b) : b).toString('base64')
const salt = () => b64(crypto.getRandomValues(new Uint8Array(16)))
const ITER = 600_000
const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits', 'deriveKey'])
const passwordSalt = salt()
const kdfSalt = salt()
const hash = b64(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(passwordSalt, 'base64'), iterations: ITER }, base, 256))
const key = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(kdfSalt, 'base64'), iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
const iv = crypto.getRandomValues(new Uint8Array(12))
const vaultCheck = `v1:${b64(iv)}:${b64(await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode('mortech-vault-check-v1')))}`

const pool = new Pool({ connectionString: url })
const db = await pool.connect()
try {
  await db.query('begin')
  await db.query(`select set_config('app.user', 'create-admin script', true)`)
  const exists = await db.query('select 1 from users where username = $1', [username])
  if (exists.rowCount) throw new Error(`User "${username}" already exists`)
  await db.query(
    `insert into users (username, display_name, email, role, password_hash, password_salt, kdf_salt, kdf_iterations, vault_check, key_version)
     values ($1, $2, $3, 'admin', $4, $5, $6, $7, $8, 1)`,
    [username, displayName, email, hash, passwordSalt, kdfSalt, ITER, vaultCheck],
  )
  await db.query('commit')
  console.log(`✓ Administrator "${username}" (${displayName}) created.${weak ? ' Warning: the password is below the strength policy.' : ''}`)
} catch (e) {
  await db.query('rollback')
  fail(e.message)
} finally {
  db.release()
  await pool.end()
}
