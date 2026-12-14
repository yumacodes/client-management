// In-memory session. The vault key never touches storage; reloading the page locks the app.
export interface SessionUser {
  id: string
  username: string
  display_name: string
  email: string | null
  role: string
  key_version: number
}

type Listener = () => void

class Session {
  user: SessionUser | null = null
  key: CryptoKey | null = null
  lastAuthAt = 0
  private listeners = new Set<Listener>()

  start(user: SessionUser, key: CryptoKey) {
    this.user = user
    this.key = key
    this.lastAuthAt = Date.now()
    this.emit()
  }
  touchAuth() {
    this.lastAuthAt = Date.now()
  }
  lock() {
    this.user = null
    this.key = null
    this.lastAuthAt = 0
    this.emit()
  }
  /** Sensitive actions need a password check within this window. */
  needsReauth(windowMs = 5 * 60_000) {
    return Date.now() - this.lastAuthAt > windowMs
  }
  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }
  emit() {
    this.listeners.forEach((l) => l())
  }
}

export const session = new Session()
