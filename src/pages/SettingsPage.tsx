import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Database, KeyRound, Settings as SettingsIcon, ShieldCheck, Trash2 } from 'lucide-react'
import { friendlyError, one, q, tx } from '../lib/db'
import { changePassword } from '../lib/auth'
import { passwordProblems } from '../lib/vault'
import { useAsync, useSession, useSettings } from '../lib/hooks'
import { fmtDateTime } from '../lib/format'
import { resources, CURRENCIES } from '../resources'
import { DataTable } from '../components/DataTable'
import { ActivityList } from '../components/ActivityList'
import { Button, Card, FormField, Notice, PageHeader, Tabs, useConfirm, useToast } from '../components/ui'

type V = Record<string, string | number | boolean | null>
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function SettingsPage() {
  const [tab, setTab] = useState('business')
  return (
    <div className="animate-in">
      <PageHeader icon={<SettingsIcon className="size-4" />} title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'business', label: 'Business profile' }, { key: 'account', label: 'Admin account' }, { key: 'security', label: 'Security' },
        { key: 'finance', label: 'Currency & finance' }, { key: 'reminders', label: 'Notifications & reminders' },
        { key: 'data', label: 'Data, exports & backups' }, { key: 'system', label: 'System' },
      ]} />
      {tab === 'business' && <SettingsForm fields={[
        ['business_name', 'Business name'], ['legal_name', 'Legal name'], ['email', 'Business email'], ['phone', 'Phone'],
        ['website', 'Website'], ['tax_id', 'Tax / VAT ID'], ['country', 'Country'], ['address', 'Address', 'textarea'],
      ]} />}
      {tab === 'account' && <AccountTab />}
      {tab === 'security' && <SecurityTab />}
      {tab === 'finance' && <div className="space-y-4">
        <SettingsForm fields={[
          ['base_currency', 'Reporting currency', 'currency'], ['fiscal_year_start_month', 'Financial year starts', 'month'],
          ['default_tax_rate', 'Default tax rate %', 'number'], ['payment_terms_days', 'Default payment terms (days)', 'int'],
          ['invoice_prefix', 'Invoice number prefix'], ['next_invoice_number', 'Next invoice number', 'int'], ['invoice_footer', 'Invoice footer', 'textarea'],
        ]} note="Amounts in other currencies are converted with the most recent rate on or before each transaction date. Without a rate they are excluded from totals, never added at face value." />
        <Card title="Exchange rates" pad={false}><div className="p-3"><DataTable resource={resources.rates} compact /></div></Card>
      </div>}
      {tab === 'reminders' && <SettingsForm fields={[
        ['reminder_days_domain', 'Domain & SSL expiry lead time (days)', 'int'], ['reminder_days_hosting', 'Hosting billing lead time (days)', 'int'],
        ['reminder_days_subscription', 'Subscription renewal lead time (days)', 'int'], ['reminder_days_contract', 'Contract renewal lead time (days)', 'int'],
        ['reminder_days_invoice', 'Invoice due lead time (days)', 'int'],
      ]} note="Reminders show in the bell menu, on the dashboard and on the Reminders page. Project deadlines alert 7 days ahead and tasks 3 days ahead." />}
      {tab === 'data' && <DataTab />}
      {tab === 'system' && <SystemTab />}
    </div>
  )
}

function SettingsForm({ fields, note }: { fields: [string, string, string?][]; note?: string }) {
  const { settings, reload } = useSettings()
  const toast = useToast()
  const [v, setV] = useState<V>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => setV(Object.fromEntries(fields.map(([k]) => [k, (settings[k] ?? '') as string]))), [settings]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    for (const [k, label, type] of fields) {
      const x = String(v[k] ?? '')
      if ((type === 'int' || type === 'number') && (x === '' || !Number.isFinite(Number(x)) || Number(x) < 0)) return toast.error(`${label}: enter a number ≥ 0.`)
      if (type === 'int' && !Number.isInteger(Number(x))) return toast.error(`${label}: whole numbers only.`)
    }
    setBusy(true)
    try {
      const keys = fields.map(([k]) => k)
      await tx([[`update business_settings set ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')}`, keys.map((k) => (v[k] === '' ? null : v[k]))]])
      toast.ok('Settings saved'); reload()
    } catch (e) { toast.error(friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <Card>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-4">
        {note && <Notice>{note}</Notice>}
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          {fields.map(([k, label, type]) => (
            <FormField key={k} label={label} wide={type === 'textarea'}>
              {type === 'textarea' ? <textarea className="input" rows={3} value={String(v[k] ?? '')} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
                : type === 'currency' ? <select className="input" value={String(v[k] ?? '')} onChange={(e) => setV({ ...v, [k]: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
                : type === 'month' ? <select className="input" value={String(v[k] ?? 1)} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
                : <input className="input" inputMode={type ? 'decimal' : undefined} value={String(v[k] ?? '')} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}
            </FormField>
          ))}
        </div>
        <Button type="submit" variant="primary" loading={busy}>Save</Button>
      </form>
    </Card>
  )
}

function AccountTab() {
  const user = useSession()
  const toast = useToast()
  const { data: u, reload } = useAsync(() => one('select id, username, display_name, email, role, last_login_at, created_at, key_version from users where id = $1', [user!.id]), [user?.id])
  const [v, setV] = useState({ display_name: '', email: '' })
  useEffect(() => { if (u) setV({ display_name: u.display_name, email: u.email ?? '' }) }, [u])
  async function save() {
    if (!v.display_name.trim()) return toast.error('Display name is required.')
    try { await tx([['update users set display_name = $2, email = nullif($3, \'\') where id = $1', [user!.id, v.display_name.trim(), v.email.trim()]]]); toast.ok('Profile saved'); reload() }
    catch (e) { toast.error(friendlyError(e)) }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Profile">
        <div className="space-y-3">
          <FormField label="Username" hint="Usernames can’t be changed."><input className="input" disabled value={u?.username ?? ''} /></FormField>
          <FormField label="Display name"><input className="input" value={v.display_name} onChange={(e) => setV({ ...v, display_name: e.target.value })} /></FormField>
          <FormField label="Email"><input className="input" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></FormField>
          <div className="text-[12px] text-faint">Role {u?.role} · created {fmtDateTime(u?.created_at)} · last sign-in {fmtDateTime(u?.last_login_at)}</div>
          <Button variant="primary" onClick={save}>Save profile</Button>
        </div>
      </Card>
      <PasswordCard />
    </div>
  )
}

function PasswordCard() {
  const toast = useToast()
  const [v, setV] = useState({ current: '', next: '', confirm: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    const p = passwordProblems(v.next)
    if (p) return setErr(p)
    if (v.next !== v.confirm) return setErr('New passwords do not match.')
    setBusy(true); setErr('')
    try { const n = await changePassword(v.current, v.next); toast.ok(`Password changed. ${n} credential(s) re-encrypted.`); setV({ current: '', next: '', confirm: '' }) }
    catch (e) { setErr((e as Error).message === 'Incorrect password.' ? 'Current password is incorrect.' : friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <Card title={<span className="inline-flex items-center gap-2"><KeyRound className="size-3.5 text-accent" />Change password & rotate vault key</span>}>
      <form onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-3">
        <Notice>Your password derives the vault key. Changing it decrypts every stored secret and re-encrypts it under a new key version, all in one transaction.</Notice>
        <FormField label="Current password"><input className="input" type="password" autoComplete="current-password" value={v.current} onChange={(e) => setV({ ...v, current: e.target.value })} /></FormField>
        <FormField label="New password" hint="12+ characters, three character classes."><input className="input" type="password" autoComplete="new-password" value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} /></FormField>
        <FormField label="Confirm new password"><input className="input" type="password" autoComplete="new-password" value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} /></FormField>
        {err && <p className="text-[12.5px] text-bad">{err}</p>}
        <Button type="submit" variant="primary" loading={busy} disabled={!v.current || !v.next}>Change password</Button>
      </form>
    </Card>
  )
}

function SecurityTab() {
  const user = useSession()
  const { data } = useAsync(() => q(`select key_version, count(*)::int as n from service_credentials where secret_enc is not null or api_key_enc is not null group by key_version`), [])
  const stale = (data ?? []).filter((r) => r.key_version !== user?.key_version).reduce((s, r) => s + r.n, 0)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SettingsForm fields={[['auto_lock_minutes', 'Auto-lock after inactivity (minutes)', 'int']]} />
      <Card title={<span className="inline-flex items-center gap-2"><ShieldCheck className="size-3.5 text-accent" />How this install is protected</span>}>
        <ul className="list-disc space-y-1.5 pl-4 text-[12.5px] text-muted">
          <li>Credential secrets: AES-256-GCM, key derived in the browser from your password (PBKDF2-SHA256, 600,000 iterations). Current key version: <span className="text-fg">v{user?.key_version}</span>{stale > 0 && <span className="text-warn"> · {stale} secret(s) on an older version</span>}.</li>
          <li>Passwords are stored only as PBKDF2 hashes with a per-user salt.</li>
          <li>Revealing or copying a secret needs a password check every 5 minutes and is logged.</li>
          <li>The app locks after inactivity and on every page reload. The vault key is never stored.</li>
          <li>Audit entries are written by database triggers and blocked from edits and deletes.</li>
        </ul>
        <div className="mt-4"><Notice tone="warn">
          <strong>This app connects to Neon directly from the browser</strong>, so the database connection string is inside the built app. Anyone with the app files can read and change records (but not decrypt vault secrets). Run it locally or behind private access (VPN, Cloudflare Access, Vercel password protection), use a dedicated Neon role, and rotate that role’s password if the build leaks.
        </Notice></div>
      </Card>
    </div>
  )
}

function DataTab() {
  const toast = useToast()
  const confirm = useConfirm()
  const counts = useAsync(() => q(`select 'clients' t, count(*) filter (where is_demo)::int demo, count(*)::int total from clients
    union all select 'projects', count(*) filter (where is_demo), count(*) from projects
    union all select 'invoices', count(*) filter (where is_demo), count(*) from invoices
    union all select 'transactions', count(*) filter (where is_demo), count(*) from financial_transactions`), [])
  const demo = (counts.data ?? []).reduce((s, r) => s + r.demo, 0)

  async function purge() {
    const ok = await confirm({
      title: 'Delete all demo data?', danger: true, confirm: 'Delete demo data', typeToConfirm: 'delete demo',
      body: <p>Removes every record flagged as demo. Your own records are not touched. The audit log keeps a record of the deletions.</p>,
    })
    if (!ok) return
    const order = ['documents', 'payments', 'invoice_items', 'invoices', 'tasks', 'maintenance_logs', 'maintenance_contracts', 'service_credentials', 'infrastructure_resources',
      'domain_events', 'domains', 'deployments', 'applications', 'project_milestones', 'client_communications', 'client_contacts']
    try {
      await tx([
        ['delete from financial_transactions where is_demo and payment_id is null', []],
        ...order.map((t) => [`delete from ${t} where is_demo`, []] as [string, unknown[]]),
        ['delete from subscriptions where is_demo', []], ['delete from hosting_accounts where is_demo', []],
        ['delete from projects where is_demo', []], ['delete from clients where is_demo', []], ['delete from exchange_rates where is_demo', []],
        ['delete from providers p where is_demo and not exists (select 1 from hosting_accounts h where h.provider_id = p.id) and not exists (select 1 from infrastructure_resources i where i.provider_id = p.id)', []],
      ])
      toast.ok('Demo data removed'); counts.reload()
    } catch (e) { toast.error(friendlyError(e)) }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Demo data">
        <div className="space-y-3 text-[13px]">
          <p className="text-muted">Seeded demo rows carry a <span className="text-accent-strong">DEMO</span> tag everywhere they appear.</p>
          <table className="w-full text-[12.5px]"><tbody>
            {counts.data?.map((r) => <tr key={r.t} className="border-b border-line/60"><td className="py-1.5 capitalize text-muted">{r.t}</td><td className="py-1.5 text-right tabular-nums">{r.demo} demo / {r.total} total</td></tr>)}
          </tbody></table>
          <Button variant="danger" icon={<Trash2 className="size-3.5" />} disabled={!demo} onClick={purge}>Delete all demo data</Button>
        </div>
      </Card>
      <Card title={<span className="inline-flex items-center gap-2"><Database className="size-3.5 text-accent" />Exports & backups</span>}>
        <div className="space-y-3 text-[12.5px] text-muted">
          <p><strong className="text-fg">Exports</strong>: every table has CSV and Excel export; Reports adds filtered CSV, Excel and print-to-PDF. Secret columns are never selected for export.</p>
          <p><strong className="text-fg">Point-in-time restore</strong>: Neon keeps a restore window (length depends on your plan). Restore or branch from any moment in the Neon console.</p>
          <p><strong className="text-fg">Off-site backup</strong>: schedule a nightly dump with the owner connection string:</p>
          <pre className="overflow-x-auto rounded-md border border-line bg-bg p-2 font-mono text-[11.5px] text-fg">pg_dump "$DATABASE_URL" -Fc -f mortech-$(date +%F).dump</pre>
          <p><strong className="text-fg">Vault recovery</strong>: secrets can only be decrypted with your admin password. A backup without the password restores everything except secrets. Keep the password in a password manager.</p>
        </div>
      </Card>
    </div>
  )
}

function SystemTab() {
  const { data } = useAsync(() => one(`select version() as pg, current_database() as db, current_user as role,
    (select max(name) from schema_migrations) as migration, (select count(*) from schema_migrations)::int as migrations,
    (select count(*) from activity_logs)::int as log_rows, pg_size_pretty(pg_database_size(current_database())) as size`), [])
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Application">
        <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-[13px]">
          <dt className="text-muted">Database</dt><dd>{data?.db}</dd>
          <dt className="text-muted">Connected role</dt><dd className="font-mono text-[12px]">{data?.role}</dd>
          <dt className="text-muted">Postgres</dt><dd className="truncate text-[12px]">{data?.pg?.split(' on ')[0]}</dd>
          <dt className="text-muted">Schema</dt><dd>{data?.migrations} migrations · latest {data?.migration}</dd>
          <dt className="text-muted">Database size</dt><dd>{data?.size}</dd>
          <dt className="text-muted">Audit entries</dt><dd>{data?.log_rows} · <Link to="/activity" className="link">open log</Link></dd>
        </dl>
      </Card>
      <Card title="Recent system activity" pad={false}><div className="max-h-80 overflow-y-auto"><ActivityList limit={20} compact /></div></Card>
    </div>
  )
}
