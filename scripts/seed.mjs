// Seeds realistic demo data (all rows flagged is_demo = true).
// Usage: npm run db:seed          -> insert demo data (skips if demo data exists)
//        npm run db:reset-demo    -> delete demo data, then insert fresh demo data
import { Pool } from '@neondatabase/serverless'
import { seedDemo } from './seed-data.mjs'

const url = process.env.DATABASE_URL || process.env.VITE_DATABASE_URL
if (!url) {
  console.error('Set DATABASE_URL or VITE_DATABASE_URL in .env')
  process.exit(1)
}
const pool = new Pool({ connectionString: url })
const db = await pool.connect()
try {
  await db.query('begin')
  const result = await seedDemo(db, { reset: process.argv.includes('--reset') })
  await db.query(result === 'exists' ? 'rollback' : 'commit')
  console.log(result === 'exists' ? 'Demo data already present. Use npm run db:reset-demo to recreate it.' : '✓ Demo data seeded.')
} catch (err) {
  await db.query('rollback')
  console.error('✗ Seed failed:', err.message)
  process.exitCode = 1
} finally {
  db.release()
  await pool.end()
}
