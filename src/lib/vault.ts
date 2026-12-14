// Client-side crypto: PBKDF2-SHA256 password hashing and vault key derivation,
// AES-256-GCM authenticated encryption for credential secrets.
// Ciphertext format: v<keyVersion>:<iv base64>:<ciphertext+tag base64>

const enc = new TextEncoder()
const dec = new TextDecoder()
export const KDF_ITERATIONS = 600_000
const VAULT_CHECK = 'mortech-vault-check-v1'

export const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export const randomSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)))

async function baseKey(password: string) {
  return crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits', 'deriveKey'])
}

/** Password verifier: PBKDF2 output, stored as base64. */
export async function hashPassword(password: string, salt: string, iterations = KDF_ITERATIONS) {
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations },
    await baseKey(password),
    256,
  )
  return b64(bits)
}

/** Vault key: separate salt, so the stored verifier can't be used as the key. */
export async function deriveVaultKey(password: string, salt: string, iterations = KDF_ITERATIONS) {
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations },
    await baseKey(password),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptWith(key: CryptoKey, version: number, plaintext: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext))
  return `v${version}:${b64(iv)}:${b64(ct)}`
}

export async function decryptWith(key: CryptoKey, payload: string) {
  const [v, iv, ct] = payload.split(':')
  if (!v?.startsWith('v') || !iv || !ct) throw new Error('Unrecognized ciphertext format')
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct))
  return dec.decode(pt)
}

export const makeVaultCheck = (key: CryptoKey, version: number) => encryptWith(key, version, VAULT_CHECK)
export async function verifyVaultCheck(key: CryptoKey, payload: string) {
  try {
    return (await decryptWith(key, payload)) === VAULT_CHECK
  } catch {
    return false
  }
}

/** Length-constant comparison of two base64 strings. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

export function passwordProblems(pw: string): string | null {
  if (pw.length < 12) return 'Use at least 12 characters.'
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length
  if (classes < 3) return 'Mix at least three of: lowercase, uppercase, digits, symbols.'
  return null
}
