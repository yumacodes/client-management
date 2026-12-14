import { q, one, tx, type Stmt } from './db'
import { session, type SessionUser } from './session'
import {
  KDF_ITERATIONS, decryptWith, deriveVaultKey, encryptWith, hashPassword, makeVaultCheck,
  randomSalt, safeEqual, verifyVaultCheck,
} from './vault'

interface UserRow extends SessionUser {
  password_hash: string
  password_salt: string
  kdf_salt: string
  kdf_iterations: number
  vault_check: string
}

const LOCK_KEY = 'mt.loginFailures'

/** Browser-side throttle. It slows guessing in the UI; it is not a server-side control. */
function throttle(): { wait: number; fails: number } {
  const s = JSON.parse(localStorage.getItem(LOCK_KEY) ?? '{"fails":0,"at":0}')
  const wait = s.fails >= 5 ? Math.min(2 ** (s.fails - 5) * 30_000, 15 * 60_000) - (Date.now() - s.at) : 0
  return { wait: Math.max(0, wait), fails: s.fails }
}
function recordFailure() {
  const s = throttle()
  localStorage.setItem(LOCK_KEY, JSON.stringify({ fails: s.fails + 1, at: Date.now() }))
}

export async function adminExists() {
  const r = await one<{ n: number }>('select count(*)::int as n from users')
  return (r?.n ?? 0) > 0
}

export async function login(username: string, password: string) {
  const t = throttle()
  if (t.wait > 0) throw new Error(`Too many failed attempts. Try again in ${Math.ceil(t.wait / 1000)}s.`)
  const u = await one<UserRow>('select * from users where username = $1', [username.trim().toLowerCase()])
  const hash = u ? await hashPassword(password, u.password_salt, u.kdf_iterations) : await hashPassword(password, 'AAAAAAAAAAAAAAAAAAAAAA==')
  if (!u || !safeEqual(hash, u.password_hash)) {
    recordFailure()
    await q(`insert into activity_logs (actor, action, entity_type, entity_label, meta) values ($1, 'login_failed', 'users', $1, $2)`,
      [username.slice(0, 64), JSON.stringify({ ua: navigator.userAgent })]).catch(() => {})
    throw new Error('Incorrect username or password.')
  }
  const key = await deriveVaultKey(password, u.kdf_salt, u.kdf_iterations)
  if (!(await verifyVaultCheck(key, u.vault_check))) throw new Error('Vault key check failed. The account record may be corrupted.')
  localStorage.removeItem(LOCK_KEY)
  session.start(pickUser(u), key)
  await tx([
    ['update users set last_login_at = now() where id = $1', [u.id]],
    [`insert into activity_logs (actor, action, entity_type, entity_id, entity_label, meta) values ($1, 'login', 'users', $2, $1, $3)`,
      [u.username, u.id, JSON.stringify({ ua: navigator.userAgent })]],
  ])
}

/** Re-check the password for sensitive actions. */
export async function reauthenticate(password: string) {
  if (!session.user) throw new Error('Locked')
  const u = await one<UserRow>('select * from users where id = $1', [session.user.id])
  if (!u) throw new Error('User not found')
  const hash = await hashPassword(password, u.password_salt, u.kdf_iterations)
  if (!safeEqual(hash, u.password_hash)) {
    recordFailure()
    throw new Error('Incorrect password.')
  }
  session.touchAuth()
}

export function logout() {
  if (session.user) {
    tx([[`insert into activity_logs (actor, action, entity_type, entity_id, entity_label) values ($1, 'logout', 'users', $2, $1)`,
      [session.user.username, session.user.id]]]).catch(() => {})
  }
  session.lock()
}

/**
 * Changes the admin password and rotates the vault key: every secret is decrypted
 * with the old key and re-encrypted with the new one in a single transaction.
 */
export async function changePassword(current: string, next: string) {
  if (!session.user || !session.key) throw new Error('Locked')
  await reauthenticate(current)
  const u = (await one<UserRow>('select * from users where id = $1', [session.user.id]))!
  const oldKey = session.key
  const version = u.key_version + 1
  const passwordSalt = randomSalt()
  const kdfSalt = randomSalt()
  const newHash = await hashPassword(next, passwordSalt)
  const newKey = await deriveVaultKey(next, kdfSalt)
  const check = await makeVaultCheck(newKey, version)

  const creds = await q<{ id: string; secret_enc: string | null; api_key_enc: string | null }>(
    'select id, secret_enc, api_key_enc from service_credentials where secret_enc is not null or api_key_enc is not null')
  const stmts: Stmt[] = []
  for (const c of creds) {
    const s = c.secret_enc ? await encryptWith(newKey, version, await decryptWith(oldKey, c.secret_enc)) : null
    const a = c.api_key_enc ? await encryptWith(newKey, version, await decryptWith(oldKey, c.api_key_enc)) : null
    stmts.push(['update service_credentials set secret_enc = $2, api_key_enc = $3, key_version = $4 where id = $1', [c.id, s, a, version]])
  }
  stmts.push([
    `update users set password_hash = $2, password_salt = $3, kdf_salt = $4, kdf_iterations = $5, vault_check = $6, key_version = $7 where id = $1`,
    [u.id, newHash, passwordSalt, kdfSalt, KDF_ITERATIONS, check, version],
  ])
  stmts.push([`insert into credential_access_logs (credential_name, actor, action) values ('(all credentials)', $1, 'reencrypt')`, [u.username]])
  await tx(stmts)
  session.start({ ...pickUser(u), key_version: version }, newKey)
  return creds.length
}

function pickUser(u: UserRow): SessionUser {
  return { id: u.id, username: u.username, display_name: u.display_name, email: u.email, role: u.role, key_version: u.key_version }
}
