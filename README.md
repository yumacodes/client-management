# Mortech Ops

Private business management platform for a freelance software agency: clients, projects,
websites/apps, domains, hosting, an encrypted credential vault, invoicing, finance, maintenance
contracts, tasks, reminders, reports and a full audit trail.

**Stack:** React 19 · Vite · Tailwind CSS 4 · React Router · Lucide · Neon Postgres
(`@neondatabase/serverless`, queried directly from the browser; no custom backend).

Design and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

> **Security model, in one line:** the browser holds the database connection string, so anyone
> with the built app can read and write the database. Vault secrets stay safe because they are
> encrypted with a key derived from your password, which is never stored. **Run this locally or
> behind private access.** Details in the architecture doc.

## Setup

1. Create a Neon project. In the Neon console, create a dedicated role for the app (e.g. `app_user`).
2. Copy `.env.example` to `.env` and fill it in:
   ```
   VITE_DATABASE_URL=postgresql://app_user:…@ep-….neon.tech/neondb?sslmode=require
   DATABASE_URL=postgresql://neondb_owner:…@ep-….neon.tech/neondb?sslmode=require   # optional, for migrations
   ```
3. Install, migrate, and (optionally) load demo data:
   ```
   npm install
   npm run db:migrate
   npm run db:seed
   ```
4. Create an administrator from the command line (the app has no sign-up or setup page):
   ```powershell
   $env:ADMIN_PASSWORD = '…'
   npm run admin:create -- --username admin --name "Your Name"
   Remove-Item Env:ADMIN_PASSWORD
   ```
   The password policy (12+ characters, three character classes) is enforced unless you add `--allow-weak`.
5. `npm run dev` and open http://127.0.0.1:5173.

If migrations ran as the owner role, grant the app role access:
```sql
grant usage on schema public to app_user;
grant select, insert, update, delete on all tables in schema public to app_user;
grant usage, select on all sequences in schema public to app_user;
grant execute on all functions in schema public to app_user;
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on 127.0.0.1:5173 |
| `npm run build` | Typecheck + production build to `dist/` |
| `npm run db:migrate` | Applies new files in `db/migrations/` once each (tracked in `schema_migrations`) |
| `npm run db:seed` | Inserts demo data (skipped if demo data already exists) |
| `npm run admin:create` | Creates an administrator (password from `ADMIN_PASSWORD`) |
| `npm run db:reset-demo` | Deletes demo rows and re-seeds them. Your own records are untouched |

Demo rows are flagged `is_demo`, show a **DEMO** tag, and can be removed in
Settings → Data, exports & backups.

## Changing the schema

Never edit an applied migration. Add `db/migrations/003_<name>.sql` and run `npm run db:migrate`.
The runner warns if an applied file's checksum changes.

## Deployment

The build is a static site (`dist/`). Because the connection string is baked in:

- Prefer running it locally (`npm run build && npm run preview`).
- If you host it (Vercel, Netlify, Cloudflare Pages), put it behind access control:
  Cloudflare Access, Vercel password protection / SSO, or a VPN. Never on an open public URL.
- `index.html` sets `noindex`, but that is not access control.
- If the build or `.env` ever leaks, reset the `app_user` password in Neon and rebuild.

## Backups & recovery

- **Neon point-in-time restore** covers accidental changes within your plan's restore window.
- **Off-site:** `pg_dump "$DATABASE_URL" -Fc -f mortech-$(date +%F).dump` on a schedule.
- **Restore:** `pg_restore -d "$TARGET_URL" --no-owner mortech-YYYY-MM-DD.dump`.
- **Vault:** secrets decrypt only with the admin password. There is no reset; if the password is lost,
  everything restores except the secrets. Keep the password in a password manager.
- **Key rotation:** Settings → Admin account → Change password re-encrypts every secret under a new
  key version in a single transaction.

## Operational notes

- **Reminders** (domain/SSL expiry, hosting and subscription renewals, invoice due/overdue, project
  deadlines, contract renewals, tasks) come from the `upcoming_reminders` view and are calculated
  whenever the app is open. For alerts while it's closed, schedule a job that queries that view
  (Neon `pg_cron`, GitHub Actions cron, etc.).
- **Documents** store metadata plus a link to the file in your own storage (Drive, Dropbox, R2).
  Without a server there is nowhere safe to hold upload keys.
- **PDFs**: invoices and reports have print layouts; use the browser's *Save as PDF*.
- **Currencies**: every amount keeps its currency. Totals convert to the reporting currency using
  the latest rate on or before each transaction date (Settings → Currency & finance). Amounts
  without a rate are left out of totals and flagged, never added at face value.
- **Audit log**: database triggers record every insert/update/delete with before/after values
  (secrets stripped). A trigger blocks updates and deletes on the log tables.
