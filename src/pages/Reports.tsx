import { useMemo, useState } from 'react'
import { BarChart3, Download, FileSpreadsheet, Printer } from 'lucide-react'
import { q } from '../lib/db'
import { refOptions } from '../lib/crud'
import { exportCsv, exportExcel } from '../lib/export'
import { useAsync, useSettings } from '../lib/hooks'
import { fmtDate, humanize, money, num } from '../lib/format'
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Spinner, cx } from '../components/ui'

type ColType = 'text' | 'money' | 'base' | 'date' | 'status' | 'int' | 'pct'
interface Col { key: string; label: string; type?: ColType; total?: boolean }
interface Report {
  key: string; title: string; group: string; description: string
  sql: string; cols: Col[]
  uses: { dates?: boolean; client?: boolean; status?: string[]; category?: string[] }
}

// $1 = from date, $2 = to date, $3 = client id, $4 = status, $5 = category (each may be null).
// No report selects credential secrets.
const REPORTS: Report[] = [
  {
    key: 'clients', group: 'Clients', title: 'Client directory', description: 'Every client with contact details and status.',
    uses: { client: true, status: ['active', 'inactive', 'prospect', 'archived'], category: ['individual', 'small_business', 'corporate', 'organization', 'startup'] },
    sql: `select client_number, name, business_name, contact_person, email, phone, country, industry, category, status, onboarded_on
          from clients where ($3::uuid is null or id = $3) and ($4::text is null or status = $4) and ($5::text is null or category = $5)
            and ($1::date is null or onboarded_on >= $1) and ($2::date is null or onboarded_on <= $2) order by name`,
    cols: [{ key: 'client_number', label: '#', type: 'int' }, { key: 'name', label: 'Client' }, { key: 'contact_person', label: 'Contact' }, { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' }, { key: 'country', label: 'Country' }, { key: 'category', label: 'Category', type: 'status' }, { key: 'status', label: 'Status', type: 'status' }, { key: 'onboarded_on', label: 'Onboarded', type: 'date' }],
  },
  {
    key: 'client_projects', group: 'Clients', title: 'Client project history', description: 'Projects per client with value received.',
    uses: { dates: true, client: true, status: ['planning', 'in_progress', 'under_review', 'awaiting_feedback', 'on_hold', 'completed', 'cancelled'] },
    sql: `select c.name as client, p.project_number, p.name as project, p.category, p.status, p.start_date, p.due_date, p.completed_on, p.price, p.currency, f.received_base
          from projects p join clients c on c.id = p.client_id join project_financials f on f.project_id = p.id
          where ($3::uuid is null or p.client_id = $3) and ($4::text is null or p.status = $4)
            and ($1::date is null or p.start_date >= $1) and ($2::date is null or p.start_date <= $2) order by c.name, p.start_date`,
    cols: [{ key: 'client', label: 'Client' }, { key: 'project', label: 'Project' }, { key: 'category', label: 'Category', type: 'status' }, { key: 'status', label: 'Status', type: 'status' },
      { key: 'start_date', label: 'Start', type: 'date' }, { key: 'due_date', label: 'Due', type: 'date' }, { key: 'price', label: 'Price', type: 'money' }, { key: 'received_base', label: 'Received', type: 'base', total: true }],
  },
  {
    key: 'projects', group: 'Clients', title: 'Project performance', description: 'Price, cost, revenue and margin by project.',
    uses: { dates: true, client: true, status: ['planning', 'in_progress', 'under_review', 'awaiting_feedback', 'on_hold', 'completed', 'cancelled'] },
    sql: `select p.name as project, c.name as client, p.status, p.progress, p.due_date, f.price_base, f.estimated_cost_base, f.actual_cost_base, f.received_base,
                 f.received_base - f.actual_cost_base as profit,
                 case when f.received_base > 0 then round((f.received_base - f.actual_cost_base) / f.received_base * 100) end as margin
          from projects p join clients c on c.id = p.client_id join project_financials f on f.project_id = p.id
          where ($3::uuid is null or p.client_id = $3) and ($4::text is null or p.status = $4)
            and ($1::date is null or p.start_date >= $1) and ($2::date is null or p.start_date <= $2) order by profit desc nulls last`,
    cols: [{ key: 'project', label: 'Project' }, { key: 'client', label: 'Client' }, { key: 'status', label: 'Status', type: 'status' }, { key: 'progress', label: 'Progress', type: 'pct' },
      { key: 'price_base', label: 'Price', type: 'base', total: true }, { key: 'estimated_cost_base', label: 'Est. cost', type: 'base', total: true }, { key: 'actual_cost_base', label: 'Actual cost', type: 'base', total: true },
      { key: 'received_base', label: 'Received', type: 'base', total: true }, { key: 'profit', label: 'Profit', type: 'base', total: true }, { key: 'margin', label: 'Margin', type: 'pct' }],
  },
  {
    key: 'client_profit', group: 'Clients', title: 'Client profitability', description: 'Revenue, direct costs and profit per client.',
    uses: { dates: true, client: true },
    sql: `select c.name as client, c.status,
            coalesce(sum(to_base(t.amount, t.currency, t.occurred_on)) filter (where t.kind = 'income'), 0) as revenue,
            coalesce(sum(to_base(t.amount, t.currency, t.occurred_on)) filter (where t.kind = 'expense'), 0) as costs,
            coalesce(sum(to_base(t.amount, t.currency, t.occurred_on)) filter (where t.kind = 'income'), 0) - coalesce(sum(to_base(t.amount, t.currency, t.occurred_on)) filter (where t.kind = 'expense'), 0) as profit,
            (select coalesce(sum(to_base(balance, currency, issue_date)), 0) from invoice_summary i where i.client_id = c.id and i.effective_status in ('sent','partially_paid','overdue')) as outstanding
          from clients c left join financial_transactions t on t.client_id = c.id and t.status = 'completed'
            and ($1::date is null or t.occurred_on >= $1) and ($2::date is null or t.occurred_on <= $2)
          where ($3::uuid is null or c.id = $3) and ($4::text is null or true)
          group by c.id order by profit desc`,
    cols: [{ key: 'client', label: 'Client' }, { key: 'status', label: 'Status', type: 'status' }, { key: 'revenue', label: 'Revenue', type: 'base', total: true },
      { key: 'costs', label: 'Direct costs', type: 'base', total: true }, { key: 'profit', label: 'Profit', type: 'base', total: true }, { key: 'outstanding', label: 'Outstanding', type: 'base', total: true }],
  },
  {
    key: 'apps', group: 'Infrastructure', title: 'Website & application inventory', description: 'Every site and app with stack and hosting.',
    uses: { client: true, status: ['development', 'staging', 'production', 'maintenance', 'suspended', 'archived'] },
    sql: `select a.name, c.name as client, a.app_type, a.production_url, a.deployment_platform, a.tech_stack, a.current_version, a.status, a.last_deployed_on, a.repo_url
          from applications a join clients c on c.id = a.client_id
          where ($3::uuid is null or a.client_id = $3) and ($4::text is null or a.status = $4) and ($1::date is null or true) and ($2::date is null or true) and ($5::text is null or true) order by c.name, a.name`,
    cols: [{ key: 'name', label: 'Application' }, { key: 'client', label: 'Client' }, { key: 'app_type', label: 'Type', type: 'status' }, { key: 'production_url', label: 'URL' },
      { key: 'deployment_platform', label: 'Platform' }, { key: 'tech_stack', label: 'Stack' }, { key: 'current_version', label: 'Version' }, { key: 'status', label: 'Status', type: 'status' }, { key: 'last_deployed_on', label: 'Last deploy', type: 'date' }],
  },
  {
    key: 'domains', group: 'Infrastructure', title: 'Domain inventory', description: 'Domains with registrar, DNS, expiry and cost.',
    uses: { client: true, status: ['active', 'expiring_soon', 'expired', 'pending_registration', 'transferred', 'cancelled'] },
    sql: `select d.name, c.name as client, r.name as registrar, n.name as dns, d.registered_on, d.expires_on, d.days_to_expiry, d.auto_renew::text as auto_renew, d.renewal_cost, d.currency, d.effective_status
          from domain_overview d join clients c on c.id = d.client_id left join providers r on r.id = d.registrar_id left join providers n on n.id = d.dns_provider_id
          where ($3::uuid is null or d.client_id = $3) and ($4::text is null or d.effective_status = $4) and ($1::date is null or d.expires_on >= $1) and ($2::date is null or d.expires_on <= $2) order by d.expires_on`,
    cols: [{ key: 'name', label: 'Domain' }, { key: 'client', label: 'Client' }, { key: 'registrar', label: 'Registrar' }, { key: 'dns', label: 'DNS' }, { key: 'expires_on', label: 'Expires', type: 'date' },
      { key: 'days_to_expiry', label: 'Days left', type: 'int' }, { key: 'auto_renew', label: 'Auto-renew' }, { key: 'renewal_cost', label: 'Renewal', type: 'money' }, { key: 'effective_status', label: 'Status', type: 'status' }],
  },
  {
    key: 'hosting', group: 'Infrastructure', title: 'Hosting inventory', description: 'Hosting accounts, plans, costs and billing dates.',
    uses: { client: true, status: ['active', 'suspended', 'cancelled', 'trial'] },
    sql: `select h.name, pr.name as provider, coalesce(c.name, 'Agency') as client, h.hosting_type, h.plan, h.billing_cycle, h.monthly_cost, h.currency, h.next_billing_on, h.billed_to, h.status,
                 (select count(*) from infrastructure_resources i where i.hosting_account_id = h.id)::int as resources
          from hosting_accounts h join providers pr on pr.id = h.provider_id left join clients c on c.id = h.client_id
          where ($3::uuid is null or h.client_id = $3) and ($4::text is null or h.status = $4) and ($1::date is null or true) and ($2::date is null or true) order by pr.name, h.name`,
    cols: [{ key: 'name', label: 'Account' }, { key: 'provider', label: 'Provider' }, { key: 'client', label: 'Client' }, { key: 'hosting_type', label: 'Type', type: 'status' }, { key: 'plan', label: 'Plan' },
      { key: 'billing_cycle', label: 'Cycle', type: 'status' }, { key: 'monthly_cost', label: 'Cost', type: 'money' }, { key: 'next_billing_on', label: 'Next bill', type: 'date' }, { key: 'resources', label: 'Resources', type: 'int' }, { key: 'status', label: 'Status', type: 'status' }],
  },
  {
    key: 'infra_costs', group: 'Infrastructure', title: 'Infrastructure expenses', description: 'Hosting, domain, infrastructure and API spend by month.',
    uses: { dates: true, client: true },
    sql: `select to_char(date_trunc('month', occurred_on), 'YYYY-MM') as month, category, count(*)::int as n, sum(to_base(amount, currency, occurred_on)) as total
          from financial_transactions where kind = 'expense' and status = 'completed'
            and category in ('hosting','domain_registration','domain_renewal','infrastructure','api')
            and ($1::date is null or occurred_on >= $1) and ($2::date is null or occurred_on <= $2) and ($3::uuid is null or client_id = $3) and ($4::text is null or true)
          group by 1, 2 order by 1 desc, 4 desc`,
    cols: [{ key: 'month', label: 'Month' }, { key: 'category', label: 'Category', type: 'status' }, { key: 'n', label: 'Count', type: 'int' }, { key: 'total', label: 'Total', type: 'base', total: true }],
  },
  {
    key: 'revenue', group: 'Finance', title: 'Revenue report', description: 'All completed income in the period.',
    uses: { dates: true, client: true, category: ['project_payment', 'development_fee', 'maintenance', 'hosting_management', 'domain_management', 'other_service'] },
    sql: `select t.occurred_on, c.name as client, p.name as project, t.description, t.category, t.method, t.reference, t.amount, t.currency, to_base(t.amount, t.currency, t.occurred_on) as amount_base
          from financial_transactions t left join clients c on c.id = t.client_id left join projects p on p.id = t.project_id
          where t.kind = 'income' and t.status = 'completed' and ($1::date is null or t.occurred_on >= $1) and ($2::date is null or t.occurred_on <= $2)
            and ($3::uuid is null or t.client_id = $3) and ($4::text is null or true) and ($5::text is null or t.category = $5) order by t.occurred_on desc`,
    cols: [{ key: 'occurred_on', label: 'Date', type: 'date' }, { key: 'client', label: 'Client' }, { key: 'project', label: 'Project' }, { key: 'description', label: 'Description' },
      { key: 'category', label: 'Category', type: 'status' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'amount_base', label: 'Base', type: 'base', total: true }],
  },
  {
    key: 'expenses', group: 'Finance', title: 'Expense report', description: 'All completed expenses in the period.',
    uses: { dates: true, client: true, category: ['hosting', 'domain_registration', 'domain_renewal', 'software', 'infrastructure', 'api', 'contractor', 'marketing', 'office', 'tax', 'other_expense'] },
    sql: `select t.occurred_on, t.description, t.category, c.name as client, p.name as project, t.method, t.amount, t.currency, to_base(t.amount, t.currency, t.occurred_on) as amount_base
          from financial_transactions t left join clients c on c.id = t.client_id left join projects p on p.id = t.project_id
          where t.kind = 'expense' and t.status = 'completed' and ($1::date is null or t.occurred_on >= $1) and ($2::date is null or t.occurred_on <= $2)
            and ($3::uuid is null or t.client_id = $3) and ($4::text is null or true) and ($5::text is null or t.category = $5) order by t.occurred_on desc`,
    cols: [{ key: 'occurred_on', label: 'Date', type: 'date' }, { key: 'description', label: 'Description' }, { key: 'category', label: 'Category', type: 'status' }, { key: 'client', label: 'Client' },
      { key: 'project', label: 'Project' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'amount_base', label: 'Base', type: 'base', total: true }],
  },
  {
    key: 'pnl', group: 'Finance', title: 'Profit and loss', description: 'Monthly income, expenses and net profit.',
    uses: { dates: true },
    sql: `select to_char(month, 'YYYY-MM') as month, income_base, expense_base, income_base - expense_base as net,
                 case when income_base > 0 then round((income_base - expense_base) / income_base * 100) end as margin
          from monthly_finance where ($1::date is null or month >= date_trunc('month', $1::date)) and ($2::date is null or month <= $2) and ($3::uuid is null or true) and ($4::text is null or true) order by month desc`,
    cols: [{ key: 'month', label: 'Month' }, { key: 'income_base', label: 'Income', type: 'base', total: true }, { key: 'expense_base', label: 'Expenses', type: 'base', total: true },
      { key: 'net', label: 'Net', type: 'base', total: true }, { key: 'margin', label: 'Margin', type: 'pct' }],
  },
  {
    key: 'outstanding', group: 'Finance', title: 'Outstanding invoices', description: 'Unpaid balances with days overdue.',
    uses: { client: true, status: ['sent', 'partially_paid', 'overdue'] },
    sql: `select number, client_name as client, project_name as project, issue_date, due_date, greatest(current_date - due_date, 0) as days_overdue, total, amount_paid, balance, currency,
                 to_base(balance, currency, issue_date) as balance_base, effective_status
          from invoice_summary where effective_status in ('sent','partially_paid','overdue') and ($3::uuid is null or client_id = $3) and ($4::text is null or effective_status = $4)
            and ($1::date is null or issue_date >= $1) and ($2::date is null or issue_date <= $2) order by due_date`,
    cols: [{ key: 'number', label: 'Invoice' }, { key: 'client', label: 'Client' }, { key: 'due_date', label: 'Due', type: 'date' }, { key: 'days_overdue', label: 'Days overdue', type: 'int' },
      { key: 'total', label: 'Total', type: 'money' }, { key: 'amount_paid', label: 'Paid', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' }, { key: 'balance_base', label: 'Balance (base)', type: 'base', total: true }, { key: 'effective_status', label: 'Status', type: 'status' }],
  },
  {
    key: 'contracts', group: 'Operations', title: 'Maintenance contracts', description: 'Service agreements, fees and renewal dates.',
    uses: { client: true, status: ['active', 'pending', 'paused', 'expired', 'cancelled'] },
    sql: `select m.name, c.name as client, a.name as application, m.contract_type, m.billing_frequency, m.fee, m.currency,
                 monthly_equivalent(to_base(m.fee, m.currency, current_date), m.billing_frequency) as monthly_base, m.start_date, m.end_date, m.renewal_date, m.status
          from maintenance_contracts m join clients c on c.id = m.client_id left join applications a on a.id = m.application_id
          where ($3::uuid is null or m.client_id = $3) and ($4::text is null or m.status = $4) and ($1::date is null or coalesce(m.renewal_date, m.end_date) >= $1) and ($2::date is null or coalesce(m.renewal_date, m.end_date) <= $2) order by m.renewal_date`,
    cols: [{ key: 'name', label: 'Contract' }, { key: 'client', label: 'Client' }, { key: 'contract_type', label: 'Type', type: 'status' }, { key: 'billing_frequency', label: 'Billing', type: 'status' },
      { key: 'fee', label: 'Fee', type: 'money' }, { key: 'monthly_base', label: 'Monthly (base)', type: 'base', total: true }, { key: 'renewal_date', label: 'Renewal', type: 'date' }, { key: 'status', label: 'Status', type: 'status' }],
  },
  {
    key: 'renewals', group: 'Operations', title: 'Upcoming renewals', description: 'Domains, SSL, hosting, subscriptions and contracts coming due.',
    uses: { client: true, category: ['domain_expiry', 'ssl_expiry', 'hosting_renewal', 'subscription_renewal', 'contract_renewal'] },
    sql: `select due_date, days_left, kind, title, detail, client_name as client, urgency from upcoming_reminders
          where kind in ('domain_expiry','ssl_expiry','hosting_renewal','subscription_renewal','contract_renewal')
            and ($3::uuid is null or client_id = $3) and ($5::text is null or kind = $5) and ($1::date is null or due_date >= $1) and ($2::date is null or due_date <= $2) and ($4::text is null or true) order by due_date`,
    cols: [{ key: 'due_date', label: 'Due', type: 'date' }, { key: 'days_left', label: 'Days', type: 'int' }, { key: 'kind', label: 'Kind', type: 'status' }, { key: 'title', label: 'Item' },
      { key: 'detail', label: 'Detail' }, { key: 'client', label: 'Client' }, { key: 'urgency', label: 'Urgency', type: 'status' }],
  },
]

export function Reports() {
  const { settings } = useSettings()
  const b = settings.base_currency
  const [key, setKey] = useState(REPORTS[0].key)
  const [f, setF] = useState({ from: '', to: '', client: '', status: '', category: '' })
  const rep = REPORTS.find((r) => r.key === key)!
  const clients = useAsync(() => refOptions('clients'), [])
  // The unused CTE gives every parameter a type, so reports need not reference all five.
  const res = useAsync(() => q(`with _params as (select $1::date, $2::date, $3::uuid, $4::text, $5::text) ${rep.sql}`, [f.from || null, f.to || null, f.client || null, f.status || null, f.category || null]), [key, f.from, f.to, f.client, f.status, f.category])
  const totals = useMemo(() => Object.fromEntries(rep.cols.filter((c) => c.total).map((c) => [c.key, (res.data ?? []).reduce((s, r) => s + Number(r[c.key] ?? 0), 0)])), [res.data, rep])

  const fmt = (c: Col, row: Record<string, any>) => {
    const v = row[c.key]
    if (v === null || v === undefined || v === '') return '—'
    switch (c.type) {
      case 'money': return money(v, row.currency ?? b)
      case 'base': return money(v, b)
      case 'date': return fmtDate(v)
      case 'int': return num(v)
      case 'pct': return `${v}%`
      case 'status': return humanize(String(v))
      default: return String(v)
    }
  }
  const exportCols = rep.cols.map((c) => ({ key: c.key, label: c.type === 'base' ? `${c.label} (${b})` : c.label, format: (r: Record<string, any>) => (c.type === 'money' || c.type === 'base' ? r[c.key] : c.type === 'date' ? r[c.key] : c.type === 'status' ? humanize(r[c.key]) : r[c.key]) }))
  const fileName = `${rep.key}-${new Date().toISOString().slice(0, 10)}`
  const select = (k: keyof typeof f, label: string, opts: { v: string; l: string }[]) => (
    <select className={cx('input w-auto', f[k] && 'border-accent/60')} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-label={label}>
      <option value="">{label}: all</option>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  )

  return (
    <div className="animate-in">
      <PageHeader icon={<BarChart3 className="size-4" />} title="Reports" description="Filter, print or export. Exports never include passwords, API keys or other secrets." />
      <div className="grid gap-4 lg:grid-cols-[230px_1fr]">
        <nav className="no-print card h-fit p-2">
          {[...new Set(REPORTS.map((r) => r.group))].map((g) => (
            <div key={g} className="mb-2">
              <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-faint">{g}</div>
              {REPORTS.filter((r) => r.group === g).map((r) => (
                <button key={r.key} onClick={() => { setKey(r.key); setF({ from: '', to: '', client: '', status: '', category: '' }) }}
                  className={cx('block w-full rounded-md px-2 py-1.5 text-left text-[13px]', key === r.key ? 'bg-hover text-fg' : 'text-muted hover:bg-hover/60 hover:text-fg')}>{r.title}</button>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-3">
          <div className="no-print flex flex-wrap items-center gap-2">
            {rep.uses.dates !== false && (
              <div className="flex items-center gap-1">
                <input type="date" className="input w-[140px]" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" />
                <span className="text-faint">–</span>
                <input type="date" className="input w-[140px]" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
              </div>
            )}
            {rep.uses.client && select('client', 'Client', (clients.data ?? []).map((c) => ({ v: c.id, l: c.label })))}
            {rep.uses.status && select('status', 'Status', rep.uses.status.map((s) => ({ v: s, l: humanize(s) })))}
            {rep.uses.category && select('category', 'Category', rep.uses.category.map((s) => ({ v: s, l: humanize(s) })))}
            <div className="ml-auto flex gap-1.5">
              <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => exportCsv(fileName, res.data ?? [], exportCols)}>CSV</Button>
              <Button size="sm" icon={<FileSpreadsheet className="size-3.5" />} onClick={() => exportExcel(fileName, res.data ?? [], exportCols)}>Excel</Button>
              <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => window.print()}>Print / PDF</Button>
            </div>
          </div>
          <Card pad={false} className="print-area">
            <div className="border-b border-line px-4 py-3">
              <div className="text-[15px] font-semibold">{rep.title}</div>
              <div className="print-muted text-[12px] text-muted">
                {rep.description} {settings.business_name} · generated {new Date().toLocaleString()}
                {(f.from || f.to) && ` · ${f.from ? fmtDate(f.from) : '…'} – ${f.to ? fmtDate(f.to) : '…'}`}
              </div>
            </div>
            {res.error ? <div className="p-4"><ErrorNote error={res.error} onRetry={res.reload} /></div> : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead><tr className="border-b border-line">{rep.cols.map((c) => <th key={c.key} className={cx('th', ['money', 'base', 'int', 'pct'].includes(c.type ?? '') && 'text-right')}>{c.type === 'base' ? `${c.label} (${b})` : c.label}</th>)}</tr></thead>
                  <tbody>
                    {(res.data ?? []).map((row, i) => (
                      <tr key={i} className="border-b border-line/60">
                        {rep.cols.map((c) => (
                          <td key={c.key} className={cx('td', ['money', 'base', 'int', 'pct'].includes(c.type ?? '') && 'text-right tabular-nums')}>
                            {c.type === 'status' && row[c.key] ? <Badge value={row[c.key]} dot={false} /> : fmt(c, row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {Object.keys(totals).length > 0 && !!res.data?.length && (
                    <tfoot><tr className="border-t border-line-strong font-semibold">
                      {rep.cols.map((c, i) => <td key={c.key} className={cx('td', c.total && 'text-right tabular-nums')}>{c.total ? money(totals[c.key], b) : i === 0 ? `Total · ${res.data!.length} rows` : ''}</td>)}
                    </tr></tfoot>
                  )}
                </table>
                {res.loading && !res.data && <div className="flex justify-center py-10"><Spinner /></div>}
                {!res.loading && !res.data?.length && <Empty title="No rows for these filters" />}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
