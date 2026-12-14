const ACRONYMS: Record<string, string> = {
  dns: 'DNS', api: 'API', ssl: 'SSL', cms: 'CMS', vps: 'VPS', paas: 'PaaS', saas: 'SaaS', cdn: 'CDN', ip: 'IP', url: 'URL', id: 'ID', ui: 'UI',
}
export const humanize = (s: string | null | undefined) =>
  s ? s.replace(/_/g, ' ').replace(/\b[a-z]+\b/gi, (w) => ACRONYMS[w.toLowerCase()] ?? w).replace(/^\w/, (c) => c.toUpperCase()) : ''

const moneyFmt = new Map<string, Intl.NumberFormat>()
export function money(amount: unknown, currency = 'USD', opts: { compact?: boolean } = {}) {
  if (amount === null || amount === undefined || amount === '') return '—'
  const n = Number(amount)
  if (!Number.isFinite(n)) return '—'
  const k = `${currency}|${opts.compact}`
  if (!moneyFmt.has(k)) {
    moneyFmt.set(k, new Intl.NumberFormat(undefined, {
      style: 'currency', currency: currency.trim() || 'USD',
      notation: opts.compact ? 'compact' : 'standard', maximumFractionDigits: opts.compact ? 1 : 2,
    }))
  }
  return moneyFmt.get(k)!.format(n)
}

export const num = (v: unknown, digits = 0) =>
  v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString(undefined, { maximumFractionDigits: digits })

/** Postgres DATE values arrive as 'YYYY-MM-DD' strings or Date objects. */
export function toDate(v: unknown): Date | null {
  if (!v) return null
  if (v instanceof Date) return v
  const s = String(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00') : new Date(s)
}
export function isoDate(v: unknown) {
  const d = toDate(v)
  if (!d || isNaN(+d)) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function fmtDate(v: unknown) {
  const d = toDate(v)
  return d && !isNaN(+d) ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'
}
export function fmtDateTime(v: unknown) {
  const d = toDate(v)
  return d && !isNaN(+d) ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}
export function daysFromToday(v: unknown) {
  const d = toDate(v)
  if (!d) return null
  const t = new Date()
  t.setHours(0, 0, 0, 0)
  const dd = new Date(d)
  dd.setHours(0, 0, 0, 0)
  return Math.round((+dd - +t) / 86_400_000)
}
export function relDays(v: unknown) {
  const n = daysFromToday(v)
  if (n === null) return ''
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return n > 0 ? `in ${n} days` : `${-n} days ago`
}
export function timeAgo(v: unknown) {
  const d = toDate(v)
  if (!d) return ''
  const s = Math.round((Date.now() - +d) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return fmtDate(d)
}
export const today = () => isoDate(new Date())
export const addDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return isoDate(d)
}
