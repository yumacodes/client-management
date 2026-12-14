// Applies db/migrations/*.sql in order, once each, tracked in schema_migrations.
// Usage: npm run db:migrate
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Pool } from '@neondatabase/serverless'

const url = process.env.DATABASE_URL || process.env.VITE_DATABASE_URL
if (!url) {
  console.error('Set DATABASE_URL or VITE_DATABASE_URL in .env')
  process.exit(1)
}

const pool = new Pool({ connectionString: url })
const dir = new URL('../db/migrations/', import.meta.url)

try {
  await pool.query(`create table if not exists schema_migrations (
    name text primary key, checksum text not null, applied_at timestamptz not null default now())`)
  const { rows } = await pool.query('select name, checksum from schema_migrations')
  const applied = new Map(rows.map((r) => [r.name, r.checksum]))
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()

  for (const file of files) {
    const sql = await readFile(new URL(file, dir), 'utf8')
    const checksum = createHash('sha256').update(sql).digest('hex')
    if (applied.has(file)) {
      if (applied.get(file) !== checksum) console.warn(`! ${file} changed after it was applied (not re-run). Add a new migration instead.`)
      continue
    }
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query(sql)
      await client.query('insert into schema_migrations (name, checksum) values ($1, $2)', [file, checksum])
      await client.query('commit')
      console.log(`✓ ${file}`)
    } catch (err) {
      await client.query('rollback')
      console.error(`✗ ${file}: ${err.message}`)
      process.exitCode = 1
      break
    } finally {
      client.release()
    }
  }
  if (!process.exitCode) console.log('Migrations up to date.')
} finally {
  await pool.end()
}
