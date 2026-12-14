import { neon, types } from '@neondatabase/serverless'
import { session } from './session'

const url = import.meta.env.VITE_DATABASE_URL as string | undefined
export const dbConfigured = Boolean(url)

// Keep DATE columns as 'YYYY-MM-DD' strings so time zones never shift them.
const DATE_OID = 1082
const typeParser = {
  getTypeParser: (id: number, format?: 'text' | 'binary') =>
    id === DATE_OID ? (v: string) => v : types.getTypeParser(id, format as 'text'),
}

const sql = url ? neon(url, { disableWarningInBrowsers: true, types: typeParser as never }) : null

export type Row = Record<string, any>
export type Stmt = [text: string, params?: unknown[]]

function client() {
  if (!sql) throw new AppError('Database is not configured. Set VITE_DATABASE_URL in .env and restart the dev server.')
  return sql
}

export class AppError extends Error {}

const FK_HINTS: Record<string, string> = {
  clients: 'This client still has related records (projects, invoices, domains…). Archive the client instead, or remove those records first.',
  projects: 'This project still has invoices, payments or transactions. Cancel or archive it instead.',
  providers: 'This provider is still used by hosting accounts or infrastructure records.',
  invoices: 'This invoice has payments. Delete the payments first or cancel the invoice instead.',
}

/** Turns Postgres errors into messages that are safe and useful to show. */
export function friendlyError(err: unknown): string {
  const e = err as { code?: string; message?: string; table?: string; constraint?: string; detail?: string }
  if (err instanceof AppError) return err.message
  switch (e?.code) {
    case '23503': {
      const m = /on table "(\w+)"/.exec(e.message ?? '')
      return (m && FK_HINTS[m[1]]) || 'This record is still referenced by other records.'
    }
    case '23505':
      return 'A record with this value already exists' + (e.constraint ? ` (${e.constraint.replace(/_key$/, '').replace(/_/g, ' ')}).` : '.')
    case '23514':
      return 'A value is out of the allowed range' + (e.constraint ? ` (${e.constraint.replace(/_check$/, '').replace(/_/g, ' ')}).` : '.')
    case '23502':
      return 'A required field is missing.'
    case '22P02':
    case '22007':
    case '22008':
      return 'A value has the wrong format.'
    case 'P0001':
    case '42501':
      return e.message ?? 'The database rejected this change.'
  }
  if (e?.message?.includes('fetch')) return 'Could not reach the database. Check your connection.'
  return 'Something went wrong. Please try again.'
}

/** Parameterized read. */
export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await client().query(text, params)) as T[]
}

export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(text, params))[0]
}

/** Runs statements in one transaction, tagged with the acting user for the audit trail. */
export async function tx(stmts: Stmt[]): Promise<Row[][]> {
  const db = client()
  const actor = session.user?.username ?? 'anonymous'
  const results = await db.transaction([
    db.query(`select set_config('app.user', $1, true)`, [actor]),
    ...stmts.map(([text, params]) => db.query(text, params ?? [])),
  ])
  return (results as Row[][]).slice(1)
}

export async function run(text: string, params: unknown[] = []): Promise<Row[]> {
  return (await tx([[text, params]]))[0]
}
