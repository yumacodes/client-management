// Builds parameterized SQL from resource configs. Identifiers come only from the
// static configs in src/resources; user input is always passed as a parameter.
import { q, one, tx, AppError, type Row, type Stmt } from './db'
import { resources } from '../resources'
import type { Field, Resource } from '../resources/types'
import { session } from './session'
import { decryptWith, encryptWith } from './vault'

const IMPLICIT: Field[] = [
  { name: 'created_at', label: 'Created', type: 'datetime', computed: true },
  { name: 'updated_at', label: 'Updated', type: 'datetime', computed: true },
]

export function fieldOf(r: Resource, name: string): Field | undefined {
  return r.fields.find((f) => f.name === name) ?? IMPLICIT.find((f) => f.name === name)
}

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new AppError(`Invalid identifier ${s}`)
  return s
}

function selectParts(r: Resource) {
  const cols = ['t.id', 't.is_demo', 't.created_at', 't.updated_at']
  if (r.archivable) cols.push('t.archived_at')
  const joins: string[] = r.joins ? [r.joins] : []
  r.fields.forEach((f, i) => {
    if (f.type === 'secret' || ['created_at', 'updated_at'].includes(f.name)) return
    cols.push(`${f.expr ?? `t.${ident(f.name)}`} as ${ident(f.name)}`)
    if (f.type === 'ref' && f.ref) {
      const target = resources[f.ref]
      const a = `r${i}`
      joins.push(`left join ${ident(target.table)} ${a} on ${a}.id = t.${ident(f.name)}`)
      cols.push(`${a}.${ident(target.label)} as ${ident(f.name)}__label`)
    }
  })
  return { cols: cols.join(', '), joins: joins.join(' '), from: `${ident(r.source ?? r.table)} t` }
}

export interface ListParams {
  search?: string
  filters?: Record<string, string>
  fixed?: Record<string, unknown>
  sort?: { field: string; dir: 'asc' | 'desc' }
  page?: number
  pageSize?: number
  archived?: boolean
  dateFrom?: string
  dateTo?: string
}

/** Builds the list query; exported separately so the SQL can be tested without a browser. */
export function buildList(r: Resource, p: ListParams = {}) {
  const { cols, joins, from } = selectParts(r)
  const where: string[] = []
  const params: unknown[] = []
  const add = (v: unknown) => (params.push(v), `$${params.length}`)

  for (const [k, v] of Object.entries({ ...r.base, ...p.fixed })) where.push(`t.${ident(k)} = ${add(v)}`)
  for (const [k, v] of Object.entries(p.filters ?? {})) {
    if (v === '' || v === undefined) continue
    const f = fieldOf(r, k)
    if (!f) continue
    if (v === '__null') where.push(`t.${ident(k)} is null`)
    else where.push(`${f.expr ?? `t.${ident(k)}`} = ${add(v)}`)
  }
  if (p.search?.trim()) {
    const s = add(`%${p.search.trim()}%`)
    where.push(`(${r.search.map((c) => `t.${ident(c)}::text ilike ${s}`).join(' or ')})`)
  }
  if (r.archivable) where.push(p.archived ? 't.archived_at is not null' : 't.archived_at is null')
  if (r.dateField && p.dateFrom) where.push(`t.${ident(r.dateField)} >= ${add(p.dateFrom)}`)
  if (r.dateField && p.dateTo) where.push(`t.${ident(r.dateField)} <= ${add(p.dateTo)}`)

  const sort = p.sort ?? r.sort
  const sf = fieldOf(r, sort.field) ?? fieldOf(r, r.sort.field)!
  const sortExpr = sf.type === 'ref' ? `${ident(sf.name)}__label` : sf.expr ?? `t.${ident(sf.name)}`
  const dir = sort.dir === 'desc' ? 'desc' : 'asc'
  const size = Math.min(p.pageSize ?? 25, 1000)
  const offset = Math.max(0, ((p.page ?? 1) - 1) * size)

  const text = `select ${cols}, count(*) over() as __total from ${from} ${joins}
     ${where.length ? 'where ' + where.join(' and ') : ''}
     order by ${sortExpr} ${dir} nulls last, t.id limit ${size} offset ${offset}`
  return { text, params }
}

export async function list(r: Resource, p: ListParams = {}) {
  const { text, params } = buildList(r, p)
  const rows = await q(text, params)
  return { rows, total: Number(rows[0]?.__total ?? 0) }
}

export function buildGet(r: Resource) {
  const { cols, joins, from } = selectParts(r)
  return `select ${cols} from ${from} ${joins} where t.id = $1`
}

export async function get(r: Resource, id: string) {
  return one(buildGet(r), [id])
}

export async function refOptions(key: string, filter?: { field: string; value: unknown }) {
  const r = resources[key]
  const params: unknown[] = []
  let where = r.archivable ? 'where archived_at is null' : ''
  if (filter?.value) {
    params.push(filter.value)
    where += `${where ? ' and' : 'where'} ${ident(filter.field)} = $1`
  }
  return q<{ id: string; label: string }>(
    `select id, ${ident(r.label)}::text as label from ${ident(r.table)} ${where} order by 2 nulls last limit 1000`, params)
}

/** Distinct values of a free-text column, for filter dropdowns. */
export async function distinctValues(r: Resource, field: string) {
  const rows = await q<{ v: string }>(
    `select distinct ${ident(field)}::text as v from ${ident(r.table)} where ${ident(field)} is not null and ${ident(field)}::text <> '' order by 1 limit 200`)
  return rows.map((x) => x.v)
}

// ───────────── Validation & coercion ─────────────
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const URL_RE = /^https?:\/\/[^\s]+$/i
const IP = /^((25[0-5]|2[0-4]\d|1?\d?\d)(\.(?!$)|$)){4}$|^[0-9a-f:]+$/i

export function validate(r: Resource, values: Row, isNew: boolean): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const f of writable(r)) {
    const v = values[f.name]
    const empty = v === '' || v === null || v === undefined
    if (f.type === 'secret') continue
    if (empty) {
      if (f.required && f.type !== 'bool') errors[f.name] = `${f.label} is required.`
      continue
    }
    const s = String(v).trim()
    switch (f.type) {
      case 'email': if (!EMAIL.test(s)) errors[f.name] = 'Enter a valid email address.'; break
      case 'url': if (!URL_RE.test(s)) errors[f.name] = 'Enter a full URL starting with https://'; break
      case 'ip': if (!IP.test(s)) errors[f.name] = 'Enter a valid IPv4 or IPv6 address.'; break
      case 'money': case 'number': case 'int': {
        const n = Number(s)
        if (!Number.isFinite(n)) errors[f.name] = 'Enter a number.'
        else if (f.type === 'int' && !Number.isInteger(n)) errors[f.name] = 'Enter a whole number.'
        else if (f.type === 'money' && !/^-?\d+(\.\d{1,2})?$/.test(s)) errors[f.name] = 'Use at most 2 decimal places.'
        else if (f.min !== undefined && n < f.min) errors[f.name] = `Must be at least ${f.min}.`
        else if (f.max !== undefined && n > f.max) errors[f.name] = `Must be at most ${f.max}.`
        break
      }
      case 'currency': if (!/^[A-Za-z]{3}$/.test(s)) errors[f.name] = 'Use a 3-letter currency code.'; break
      case 'select': case 'status': if (f.options && !f.options.includes(s)) errors[f.name] = 'Choose a valid option.'; break
    }
  }
  if (r.key === 'domains' && values.name && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(String(values.name))) {
    errors.name = 'Lowercase domain only, e.g. example.com (no https://).'
  }
  for (const [a, b] of [['start_date', 'due_date'], ['start_date', 'end_date'], ['issue_date', 'due_date']]) {
    if (values[a] && values[b] && values[b] < values[a]) errors[b] = 'Must be on or after the start date.'
  }
  void isNew
  return errors
}

export const writable = (r: Resource) => r.fields.filter((f) => !f.computed)

function coerce(f: Field, v: unknown): unknown {
  if (f.type === 'bool') return Boolean(v)
  if (v === '' || v === undefined || v === null) return null
  const s = String(v).trim()
  switch (f.type) {
    case 'int': return parseInt(s, 10)
    case 'money': case 'number': return s
    case 'currency': return s.toUpperCase()
    case 'datetime': return new Date(s).toISOString()
    case 'text': case 'email': case 'url': return s
    default: return v
  }
}

async function secretValue(plain: string) {
  if (!session.key || !session.user) throw new AppError('The vault is locked.')
  return encryptWith(session.key, session.user.key_version, plain)
}

export async function create(r: Resource, values: Row): Promise<string> {
  const id = crypto.randomUUID()
  const cols = ['id']
  const params: unknown[] = [id]
  for (const [k, v] of Object.entries(r.base ?? {})) { cols.push(ident(k)); params.push(v) }
  let hasSecret = false
  for (const f of writable(r)) {
    if (r.base && f.name in r.base) continue
    if (f.type === 'secret') {
      if (!values[f.name]) continue
      hasSecret = true
      cols.push(ident(f.name)); params.push(await secretValue(String(values[f.name])))
      continue
    }
    if (values[f.name] === undefined) continue
    cols.push(ident(f.name)); params.push(coerce(f, values[f.name]))
  }
  if (hasSecret) cols.push('key_version'), params.push(session.user!.key_version)
  const stmts: Stmt[] = [[`insert into ${ident(r.table)} (${cols.join(', ')}${hasSecret ? ', secret_updated_at' : ''})
    values (${params.map((_, i) => `$${i + 1}`).join(', ')}${hasSecret ? ', now()' : ''})`, params]]
  if (r.table === 'service_credentials') stmts.push(credLog(id, String(values.name), 'create'))
  await tx(stmts)
  return id
}

export async function update(r: Resource, id: string, values: Row, original: Row) {
  const sets: string[] = []
  const params: unknown[] = [id]
  let secretChanged = false
  for (const f of writable(r)) {
    if (r.base && f.name in r.base) continue
    if (f.type === 'secret') {
      if (values[f.name] === '__clear__') { params.push(null); sets.push(`${ident(f.name)} = $${params.length}`); secretChanged = true }
      else if (values[f.name]) { params.push(await secretValue(String(values[f.name]))); sets.push(`${ident(f.name)} = $${params.length}`); secretChanged = true }
      continue
    }
    if (!(f.name in values)) continue
    const next = coerce(f, values[f.name])
    const prev = coerce(f, original[f.name] instanceof Date ? (original[f.name] as Date).toISOString() : original[f.name])
    if (String(next ?? '') === String(prev ?? '')) continue
    params.push(next)
    sets.push(`${ident(f.name)} = $${params.length}`)
  }
  if (secretChanged) sets.push('secret_updated_at = now()', `key_version = ${Number(session.user!.key_version)}`)
  if (!sets.length) return false
  const stmts: Stmt[] = [[`update ${ident(r.table)} set ${sets.join(', ')} where id = $1`, params]]
  if (r.table === 'service_credentials') stmts.push(credLog(id, String(values.name ?? original.name), 'update'))
  await tx(stmts)
  return true
}

export async function remove(r: Resource, ids: string[]) {
  const stmts: Stmt[] = []
  if (r.table === 'service_credentials') {
    const rows = await q<{ id: string; name: string }>('select id, name from service_credentials where id = any($1)', [ids])
    rows.forEach((c) => stmts.push(credLog(c.id, c.name, 'delete')))
  }
  stmts.push([`delete from ${ident(r.table)} where id = any($1::uuid[])`, [ids]])
  await tx(stmts)
}

export async function setArchived(r: Resource, ids: string[], archived: boolean) {
  if (!r.archivable) return
  const status = r.key === 'clients' ? (archived ? `, status = 'archived'` : `, status = 'inactive'`) : ''
  await tx([[`update ${ident(r.table)} set archived_at = ${archived ? 'now()' : 'null'}${status} where id = any($1::uuid[])`, [ids]]])
}

function credLog(id: string, name: string, action: string): Stmt {
  return [`insert into credential_access_logs (credential_id, credential_name, actor, action, user_agent) values ($1, $2, $3, $4, $5)`,
    [action === 'delete' ? null : id, name, session.user?.username ?? 'unknown', action, navigator.userAgent.slice(0, 200)]]
}

/** Fetches and decrypts one secret, writing an access-log row in the same transaction. */
export async function revealSecret(id: string, field: 'secret_enc' | 'api_key_enc', action: string) {
  if (!session.key) throw new AppError('The vault is locked.')
  const [, rows] = await tx([
    credLogFor(id, action),
    [`select ${ident(field)} as v from service_credentials where id = $1`, [id]],
  ])
  const v = rows[0]?.v as string | null
  if (!v) return null
  try {
    return await decryptWith(session.key, v)
  } catch {
    throw new AppError('Could not decrypt this secret with the current key. It may predate a password change that did not complete.')
  }
}

function credLogFor(id: string, action: string): Stmt {
  return [`insert into credential_access_logs (credential_id, credential_name, actor, action, user_agent)
           select id, name, $2, $3, $4 from service_credentials where id = $1`,
    [id, session.user?.username ?? 'unknown', action, navigator.userAgent.slice(0, 200)]]
}

export async function logCredentialAction(id: string, action: string) {
  await tx([credLogFor(id, action)])
}
