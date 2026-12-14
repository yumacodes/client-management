# Mortech Ops — System Design

Private business management platform for a freelance software agency.

## 1. Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│ React + Vite + Tailwind + React Router + Lucide                 │
│                                                                 │
│  pages/  ── resource configs ──►  lib/crud.ts (SQL builder)     │
│                                   lib/db.ts  (@neondatabase/    │
│  lib/vault.ts (WebCrypto AES-256-GCM, PBKDF2)    serverless)    │
└──────────────────────────────────────┬──────────────────────────┘
                                       │ HTTPS (Neon HTTP SQL)
┌──────────────────────────────────────▼──────────────────────────┐
│ Neon Postgres                                                   │
│  tables · FK/CHECK constraints · indexes                        │
│  triggers: updated_at, audit trail, payment → ledger sync,      │
│            append-only activity log                             │
│  views: computed invoice totals/status, project financials,     │
│         domain effective status, upcoming reminders             │
│  function: to_base(amount, currency, date) currency conversion  │
└─────────────────────────────────────────────────────────────────┘
```

**There is no custom backend.** At the owner's request the app runs SQL directly
against Neon through the official serverless driver. Every query is
parameterized; table and column names come only from static configs in code,
never from user input.

### Security model (read this)

Because the browser holds `VITE_DATABASE_URL`, **anyone who gets the built app
gets full database access.** The design compensates where it can:

| Concern | Mitigation |
| --- | --- |
| Vault secrets | Encrypted **in the browser** with AES-256-GCM. The key is derived from the admin password (PBKDF2-SHA256, 600k iterations) and never stored or sent. A database leak exposes ciphertext only. |
| Encryption versioning | Every ciphertext is prefixed `v1:` and rows carry `key_version`. Changing the admin password re-encrypts the whole vault in one DB transaction. |
| Secrets in lists, search, exports | Secret columns are never selected by list/search/export queries. They are fetched one row at a time on an explicit reveal, which writes a `credential_access_logs` row. |
| Re-authentication | Revealing or copying a secret requires the password again if the last check was more than 5 minutes ago. The vault auto-locks after inactivity. |
| Audit trail | Postgres triggers record every insert/update/delete (with secret columns stripped). `activity_logs` rejects UPDATE/DELETE through a trigger. |
| Admin provisioning | Only via `npm run admin:create` (CLI). The app has no registration or setup page. |
| Login | Password is hashed with PBKDF2 and checked locally. **This is a lock screen, not server-side auth**: it protects the vault key and the UI, not the database. |

**Run it locally or behind private access** (e.g. Cloudflare Access, Vercel
password protection, VPN). Do not deploy it to a public URL. Use a dedicated
Neon role for the app, and rotate its password if the build ever leaks.

### What a no-backend design cannot do

- **Scheduled jobs.** Reminders are computed live by the `upcoming_reminders` view
  whenever the app is open. Nothing runs while it's closed. A Neon-side
  `pg_cron` job or an external cron can be added later.
- **File uploads.** Without a server there is nowhere safe to keep object-storage
  keys. Documents store metadata plus a link to where the file lives
  (Google Drive, Dropbox, R2 public/presigned links, etc.).
- **PDF generation.** Invoices and reports use print-optimized pages; the
  browser's "Save as PDF" produces the PDF.

## 2. Entity relationships

```mermaid
erDiagram
  users ||--o{ credential_access_logs : "reveals"
  clients ||--o{ client_contacts : has
  clients ||--o{ client_communications : has
  clients ||--o{ projects : owns
  clients ||--o{ applications : owns
  clients ||--o{ domains : owns
  clients ||--o{ hosting_accounts : uses
  clients ||--o{ service_credentials : has
  clients ||--o{ invoices : billed
  clients ||--o{ payments : pays
  clients ||--o{ financial_transactions : involves
  clients ||--o{ maintenance_contracts : signs
  projects ||--o{ project_milestones : has
  projects ||--o{ applications : delivers
  projects ||--o{ invoices : billed
  projects ||--o{ tasks : has
  applications ||--o{ deployments : "versions / releases"
  applications ||--o{ domains : "served at"
  applications ||--o{ infrastructure_resources : "runs on"
  applications ||--o{ service_credentials : "accessed with"
  applications ||--o{ maintenance_contracts : covered
  providers ||--o{ hosting_accounts : provides
  providers ||--o{ infrastructure_resources : provides
  providers ||--o{ domains : "registrar / DNS (separately)"
  providers ||--o{ service_credentials : "for service"
  providers ||--o{ subscriptions : bills
  hosting_accounts ||--o{ infrastructure_resources : contains
  domains ||--o{ domain_events : "renewals / transfers"
  invoices ||--o{ invoice_items : contains
  invoices ||--o{ payments : "paid by"
  payments ||--|| financial_transactions : "ledger row (trigger)"
  maintenance_contracts ||--o{ maintenance_logs : "service history"
  maintenance_contracts ||--o{ tasks : schedules
  documents }o--o| clients : "attached to any of"
  exchange_rates }o--|| business_settings : "convert to base currency"
```

Key decisions:

- **`providers`** is a catalog (Vercel, Cloudflare, Namecheap, ...). Domains reference
  a registrar *and* a DNS provider separately; hosting accounts, infrastructure
  resources, credentials and subscriptions each reference a provider independently.
- **`infrastructure_resources`** models "one app uses many providers": each row is
  one role (hosting, dns, database, storage, cdn, email, deployment) for one app.
- **`deployments`** doubles as the application version history (version, env, commit).
- **Money** is `NUMERIC(14,2)` with a currency on every row. `to_base()` converts
  using the most recent `exchange_rates` row on or before the transaction date;
  amounts without a rate are excluded from totals and reported as "unconverted".
- **Invoices** store only the manual status (draft/sent/cancelled). Paid, partially
  paid and overdue are derived in `invoice_summary` from payments and due date,
  so they can't drift.
- **Payments** sync to the `financial_transactions` ledger by trigger, so revenue
  reports have one source.
- **Deletion:** client foreign keys are `ON DELETE RESTRICT`. Clients are archived
  (`archived_at`); a hard delete only works once nothing references the client.
- **Demo data:** `is_demo` flag on seeded rows, shown as a badge, removable from Settings.
- **Multi-user later:** `users.role` exists; triggers record the acting user via
  `app.user` set per transaction.

## 3. Modules

Dashboard · Clients · Projects · Applications · Tasks · Domains · Hosting ·
Credentials · Deployments · Finance overview · Transactions · Invoices ·
Payments · Expenses · Maintenance · Subscriptions · Documents · Reminders ·
Reports · Activity log · Settings · Global search.

Most list/create/edit screens are generated from **resource configs**
(`src/resources/*.ts`): fields, validation, columns, filters and relations
declared once, rendered by shared `DataTable` and `RecordForm` components.
Detail pages (client, project, application, invoice) are hand-built to show
every related record.

## 4. Phases

1. Design (this doc)
2. Foundation: Vite/React/Tailwind, migrations, Neon connection, lock screen, layout
3. Core: dashboard, clients, projects, applications, domains, hosting, credentials
4. Finance: transactions, invoices, payments, expenses, profitability
5. Operations: maintenance, tasks, reminders, subscriptions, documents
6. Reporting: reports, CSV/Excel export, print/PDF, activity log
7. Hardening: typecheck, build, manual verification against seeded DB
8. Operations docs: README (setup, migrate, seed, backup)
