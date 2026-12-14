import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, ExternalLink, Eye, EyeOff, GitBranch, Globe, KeyRound, LayoutDashboard, ShieldCheck } from 'lucide-react'
import type { Resource } from '../resources/types'
import type { Row } from '../lib/db'
import { friendlyError, q } from '../lib/db'
import * as crud from '../lib/crud'
import { useAsync, useSettings } from '../lib/hooks'
import { daysFromToday, fmtDate, fmtDateTime, humanize, money, timeAgo } from '../lib/format'
import { ensureRecentAuth } from '../components/Reauth'
import { Badge, Button, Card, Empty, IconButton, Stat, cx, useToast } from '../components/ui'
import { ReminderList } from '../components/ReminderList'

export function DetailExtras({ resource: r, record }: { resource: Resource; record: Row; onChanged: () => void }) {
  switch (r.key) {
    case 'clients': return <ClientSummary id={record.id} />
    case 'projects': return <ProjectSummary record={record} />
    case 'applications': return <AppLinks record={record} />
    case 'credentials': return <VaultPanel record={record} />
    case 'domains': return <DomainCountdown record={record} />
    case 'hosting': return record.dashboard_url ? <LinkBar links={[{ href: record.dashboard_url, label: 'Open provider dashboard', icon: <LayoutDashboard className="size-3.5" /> }]} /> : null
    default: return null
  }
}

function LinkBar({ links }: { links: { href?: string | null; label: string; icon: React.ReactNode }[] }) {
  const ok = links.filter((l) => l.href)
  if (!ok.length) return null
  return (
    <div className="flex flex-wrap gap-2">
      {ok.map((l) => (
        <a key={l.label} href={l.href!} target="_blank" rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-raised px-3 text-[13px] hover:border-line-strong hover:bg-hover">
          {l.icon}{l.label}<ExternalLink className="size-3 text-faint" />
        </a>
      ))}
    </div>
  )
}

function ClientSummary({ id }: { id: string }) {
  const { settings } = useSettings()
  const { data } = useAsync(() => q(`
    select
      (select count(*) from projects where client_id = $1)::int as projects,
      (select count(*) from projects where client_id = $1 and status in ('planning','in_progress','under_review','awaiting_feedback'))::int as active_projects,
      (select count(*) from applications where client_id = $1)::int as apps,
      (select count(*) from domains where client_id = $1)::int as domains,
      (select coalesce(sum(to_base(total, currency, issue_date)),0) from invoice_summary where client_id = $1 and effective_status <> 'cancelled') as invoiced,
      (select coalesce(sum(to_base(amount, currency, occurred_on)),0) from financial_transactions where client_id = $1 and kind = 'income' and status = 'completed') as paid,
      (select coalesce(sum(to_base(balance, currency, issue_date)),0) from invoice_summary where client_id = $1 and effective_status in ('sent','partially_paid','overdue')) as outstanding,
      (select coalesce(sum(to_base(amount, currency, occurred_on)),0) from financial_transactions where client_id = $1 and kind = 'expense' and status = 'completed') as costs,
      (select count(*) from maintenance_contracts where client_id = $1 and status = 'active')::int as contracts`, [id]).then((r) => r[0]), [id])
  const b = settings.base_currency
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Projects" value={data?.projects ?? '—'} sub={`${data?.active_projects ?? 0} active`} />
        <Stat label="Sites & apps" value={data?.apps ?? '—'} sub={`${data?.domains ?? 0} domains`} />
        <Stat label="Invoiced" value={money(data?.invoiced, b, { compact: true })} />
        <Stat label="Received" value={money(data?.paid, b, { compact: true })} tone="ok" />
        <Stat label="Outstanding" value={money(data?.outstanding, b, { compact: true })} tone={Number(data?.outstanding) > 0 ? 'warn' : undefined} />
        <Stat label="Net from client" value={money(Number(data?.paid ?? 0) - Number(data?.costs ?? 0), b, { compact: true })} sub={`${data?.contracts ?? 0} active contracts`} />
      </div>
      <Card title="Upcoming for this client" pad={false}><ReminderList clientId={id} limit={6} /></Card>
    </div>
  )
}

function ProjectSummary({ record: p }: { record: Row }) {
  const { settings } = useSettings()
  const b = settings.base_currency
  const { data: f } = useAsync(() => q('select * from project_financials where project_id = $1', [p.id]).then((r) => r[0]), [p.id])
  const price = Number(f?.price_base ?? 0)
  const received = Number(f?.received_base ?? 0)
  const cost = Number(f?.actual_cost_base ?? 0)
  const profit = received - cost
  const margin = received > 0 ? Math.round((profit / received) * 100) : null
  const late = p.due_date && !['completed', 'cancelled'].includes(p.status) && (daysFromToday(p.due_date) ?? 0) < 0
  return (
    <div className="space-y-3">
      {f && f.price_base === null && <p className="text-[12px] text-warn">No exchange rate from {p.currency} to {b}. Add one in Settings → Exchange rates to see base-currency figures.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Agreed price" value={money(p.price, p.currency)} sub={p.currency !== b ? `≈ ${money(price, b)}` : undefined} />
        <Stat label="Received" value={money(received, b)} sub={price ? `${Math.round((received / price) * 100)}% of price` : undefined} tone="ok" />
        <Stat label="Outstanding" value={money(Math.max(price - received, 0), b)} tone={price - received > 0 ? 'warn' : undefined} sub={`Invoiced ${money(f?.invoiced_base, b)}`} />
        <Stat label="Est. cost" value={money(f?.estimated_cost_base, b)} />
        <Stat label="Actual cost" value={money(cost, b)} tone={cost > Number(f?.estimated_cost_base ?? 0) ? 'bad' : undefined} />
        <Stat label="Profit to date" value={money(profit, b)} sub={margin !== null ? `${margin}% margin` : 'No revenue yet'} tone={profit >= 0 ? 'ok' : 'bad'} />
      </div>
      <div className="flex flex-wrap gap-4 text-[12.5px] text-muted">
        <span>Milestones: <span className="text-fg">{f?.milestones_done ?? 0}/{f?.milestone_count ?? 0}</span></span>
        <span>Open tasks: <span className="text-fg">{f?.open_tasks ?? 0}</span></span>
        {p.due_date && <span>Due: <span className={cx(late ? 'text-bad' : 'text-fg')}>{fmtDate(p.due_date)}{late && ' (late)'}</span></span>}
      </div>
    </div>
  )
}

function AppLinks({ record: a }: { record: Row }) {
  return <LinkBar links={[
    { href: a.production_url, label: 'Open production', icon: <Globe className="size-3.5" /> },
    { href: a.staging_url, label: 'Open staging', icon: <Globe className="size-3.5" /> },
    { href: a.repo_url, label: 'Open repository', icon: <GitBranch className="size-3.5" /> },
  ]} />
}

function DomainCountdown({ record: d }: { record: Row }) {
  const days = d.days_to_expiry
  if (days === null || days === undefined) return null
  return (
    <div className={cx('card flex items-center justify-between p-4', days < 0 ? 'border-bad/40' : days <= 30 ? 'border-warn/40' : '')}>
      <div>
        <div className="text-[12px] text-muted">{days < 0 ? 'Expired' : 'Expires in'}</div>
        <div className={cx('text-[26px] font-semibold tabular-nums', days < 0 ? 'text-bad' : days <= 30 ? 'text-warn' : 'text-fg')}>
          {days < 0 ? `${-days} days ago` : `${days} days`}
        </div>
        <div className="text-[12px] text-faint">{fmtDate(d.expires_on)} · auto-renew {d.auto_renew ? 'on' : 'off'} · renewal {money(d.renewal_cost, d.currency)}</div>
      </div>
      <Badge value={d.effective_status} />
    </div>
  )
}

function VaultPanel({ record: c }: { record: Row }) {
  const toast = useToast()
  const [shown, setShown] = useState<Record<string, string | null>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const { data: hasRow, reload: reloadHas } = useAsync(() => q('select secret_enc is not null as s, api_key_enc is not null as a from service_credentials where id = $1', [c.id]).then((r) => r[0]), [c.id])
  const log = useAsync(() => q('select * from credential_access_logs where credential_id = $1 order by created_at desc limit 25', [c.id]), [c.id])

  async function reveal(field: 'secret_enc' | 'api_key_enc', mode: 'reveal' | 'copy') {
    if (mode === 'reveal' && shown[field]) { setShown((s) => ({ ...s, [field]: null })); return }
    if (!(await ensureRecentAuth())) return
    setBusy(field + mode)
    try {
      const action = `${mode}_${field === 'secret_enc' ? 'secret' : 'api_key'}`
      const v = await crud.revealSecret(c.id, field, action)
      if (v === null) { toast.error('Nothing stored.'); return }
      if (mode === 'copy') {
        await navigator.clipboard.writeText(v)
        toast.ok('Copied. Clipboard clears in 30 seconds.')
        setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30_000)
      } else {
        setShown((s) => ({ ...s, [field]: v }))
        setTimeout(() => setShown((s) => ({ ...s, [field]: null })), 30_000)
      }
      log.reload()
    } catch (e) {
      toast.error(friendlyError(e))
    } finally { setBusy(null) }
  }
  async function copyPlain(v: string, label: string) {
    await navigator.clipboard.writeText(v)
    toast.ok(`${label} copied`)
    if (label === 'Username') crud.logCredentialAction(c.id, 'copy_username').then(log.reload).catch(() => {})
  }

  const row = (label: string, value: React.ReactNode, actions: React.ReactNode) => (
    <div className="flex items-center gap-3 border-b border-line/60 py-2.5 last:border-0">
      <div className="w-32 shrink-0 text-[12.5px] text-muted">{label}</div>
      <div className="min-w-0 flex-1 truncate font-mono text-[13px]">{value}</div>
      <div className="flex gap-0.5">{actions}</div>
    </div>
  )
  const secretRow = (label: string, field: 'secret_enc' | 'api_key_enc', present: boolean) => row(label,
    present ? (shown[field] ?? '••••••••••••') : <span className="font-sans text-faint">Not stored</span>,
    present && <>
      <IconButton label={shown[field] ? 'Hide' : 'Reveal'} disabled={!!busy} onClick={() => reveal(field, 'reveal')}>{shown[field] ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</IconButton>
      <IconButton label="Copy" disabled={!!busy} onClick={() => reveal(field, 'copy')}><Copy className="size-3.5" /></IconButton>
    </>)

  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <Card title={<span className="inline-flex items-center gap-2"><KeyRound className="size-3.5 text-accent" />Access</span>}
        actions={c.login_url && <a href={c.login_url} target="_blank" rel="noopener noreferrer"><Button size="sm" icon={<ExternalLink className="size-3.5" />}>Open login</Button></a>}>
        {c.username && row('Username', c.username, <IconButton label="Copy username" onClick={() => copyPlain(c.username, 'Username')}><Copy className="size-3.5" /></IconButton>)}
        {c.email && row('Email', c.email, <IconButton label="Copy email" onClick={() => copyPlain(c.email, 'Email')}><Copy className="size-3.5" /></IconButton>)}
        {c.account_identifier && row('Account ID', c.account_identifier, <IconButton label="Copy" onClick={() => copyPlain(c.account_identifier, 'Account ID')}><Copy className="size-3.5" /></IconButton>)}
        {secretRow('Password / secret', 'secret_enc', !!hasRow?.s)}
        {secretRow('API key', 'api_key_enc', !!hasRow?.a)}
        <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-faint" onClick={reloadHas}>
          <ShieldCheck className="size-3.5" />AES-256-GCM, encrypted in this browser. Secret last changed {c.secret_updated_at ? timeAgo(c.secret_updated_at) : 'never'}.
        </p>
      </Card>
      <Card title="Access history" pad={false}>
        {log.data?.length ? (
          <ol className="max-h-72 divide-y divide-line/60 overflow-y-auto">
            {log.data.map((l) => (
              <li key={l.id} className="flex items-center justify-between px-4 py-2 text-[12.5px]">
                <span>{humanize(l.action)}</span>
                <span className="text-faint" title={fmtDateTime(l.created_at)}>{l.actor} · {timeAgo(l.created_at)}</span>
              </li>
            ))}
          </ol>
        ) : <Empty title="No access recorded yet" />}
      </Card>
    </div>
  )
}

export { Link }
