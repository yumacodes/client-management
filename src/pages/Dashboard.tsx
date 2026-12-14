import { Link } from 'react-router-dom'
import {
  AlertTriangle, AppWindow, CircleDollarSign, FolderKanban, Globe, Receipt, Repeat, TrendingUp, Users, Wallet, Wrench,
} from 'lucide-react'
import { q } from '../lib/db'
import { useAsync, useSession, useSettings } from '../lib/hooks'
import { fmtDate, money, timeAgo } from '../lib/format'
import { BarList, MonthlyChart } from '../components/Charts'
import { ReminderList } from '../components/ReminderList'
import { ActivityList } from '../components/ActivityList'
import { Badge, Card, ErrorNote, Loading, PageHeader, Progress, Stat, cx } from '../components/ui'

const STATS_SQL = `
select
  (select count(*) from clients where archived_at is null)::int as clients,
  (select count(*) from clients where archived_at is null and status = 'active')::int as active_clients,
  (select count(*) from clients where archived_at is null and status = 'inactive')::int as inactive_clients,
  (select count(*) from clients where archived_at is null and status = 'prospect')::int as prospects,
  (select count(*) from projects where archived_at is null)::int as projects,
  (select count(*) from projects where archived_at is null and status in ('planning','in_progress','under_review','awaiting_feedback'))::int as active_projects,
  (select count(*) from projects where status = 'completed')::int as completed_projects,
  (select count(*) from applications where archived_at is null)::int as apps,
  (select count(*) from applications where status = 'production')::int as apps_live,
  (select count(*) from domains where status = 'active')::int as domains,
  (select count(*) from domain_overview where effective_status in ('expired','expiring_soon'))::int as domains_attention,
  (select count(*) from maintenance_contracts where status = 'active')::int as contracts,
  (select coalesce(sum(monthly_equivalent(to_base(fee, currency, current_date), billing_frequency)), 0) from maintenance_contracts where status = 'active') as contract_mrr,
  (select coalesce(sum(to_base(balance, currency, issue_date)), 0) from invoice_summary where effective_status in ('sent','partially_paid','overdue')) as outstanding,
  (select count(*) from invoice_summary where effective_status = 'overdue')::int as overdue_count,
  (select coalesce(sum(to_base(balance, currency, issue_date)), 0) from invoice_summary where effective_status = 'overdue') as overdue_amount,
  (select coalesce(sum(income_base), 0) from monthly_finance) as revenue,
  (select coalesce(sum(expense_base), 0) from monthly_finance) as expenses,
  (select coalesce(sum(income_base), 0) from monthly_finance where month >= date_trunc('month', current_date) - interval '11 months') as revenue_12m,
  (select coalesce(sum(expense_base), 0) from monthly_finance where month >= date_trunc('month', current_date) - interval '11 months') as expenses_12m,
  (select coalesce(sum(unconverted_count), 0) from monthly_finance)::int as unconverted,
  (select coalesce(sum(monthly_equivalent(to_base(cost, currency, current_date), billing_cycle)), 0) from subscriptions where status in ('active','trial')) as subs_monthly,
  (select coalesce(sum(to_base(case billing_cycle when 'annual' then round(monthly_cost/12,2) when 'quarterly' then round(monthly_cost/3,2) when 'free' then 0 else monthly_cost end, currency, current_date)), 0)
     from hosting_accounts where status in ('active','trial') and billed_to = 'agency'
       and not exists (select 1 from subscriptions s where s.provider_id = hosting_accounts.provider_id and s.status = 'active')) as hosting_monthly`

const MONTHLY_SQL = `
select to_char(m, 'YYYY-MM-DD') as month, coalesce(f.income_base, 0) as income, coalesce(f.expense_base, 0) as expense
from generate_series(date_trunc('month', current_date) - interval '11 months', date_trunc('month', current_date), interval '1 month') m
left join monthly_finance f on f.month = m::date order by m`

const BY_CLIENT_SQL = `
select c.id, c.name, sum(to_base(t.amount, t.currency, t.occurred_on)) as value
from financial_transactions t join clients c on c.id = t.client_id
where t.kind = 'income' and t.status = 'completed' and t.occurred_on >= current_date - 365
group by c.id, c.name order by value desc nulls last limit 6`

const PROFIT_SQL = `
select p.id, p.name, p.status, c.name as client, f.received_base, f.actual_cost_base, f.price_base,
  (f.received_base - f.actual_cost_base) as profit
from projects p join project_financials f on f.project_id = p.id join clients c on c.id = p.client_id
where p.archived_at is null and p.status <> 'cancelled'
order by profit desc nulls last limit 8`

const RECENT_SQL = `
select (select json_agg(x) from (select p.id, p.name, p.status, p.progress, p.due_date, c.name as client from projects p join clients c on c.id = p.client_id where p.archived_at is null order by p.created_at desc limit 5) x) as projects,
       (select json_agg(x) from (select id, name, category, status, created_at, onboarded_on from clients where archived_at is null order by onboarded_on desc nulls last, created_at desc limit 5) x) as clients,
       (select json_agg(x) from (
          select c.id, c.name from clients c where c.status = 'active' and c.archived_at is null
            and not exists (select 1 from projects p where p.client_id = c.id and p.status in ('planning','in_progress','under_review','awaiting_feedback'))
            and not exists (select 1 from financial_transactions t where t.client_id = c.id and t.occurred_on > current_date - 90)
            and not exists (select 1 from maintenance_contracts m where m.client_id = c.id and m.status = 'active')
          limit 5) x) as dormant`

export function Dashboard() {
  const user = useSession()
  const { settings } = useSettings()
  const b = settings.base_currency
  const stats = useAsync(() => q(STATS_SQL).then((r) => r[0]), [])
  const monthly = useAsync(() => q(MONTHLY_SQL), [])
  const byClient = useAsync(() => q(BY_CLIENT_SQL), [])
  const profit = useAsync(() => q(PROFIT_SQL), [])
  const recent = useAsync(() => q(RECENT_SQL).then((r) => r[0]), [])

  if (stats.error) return <ErrorNote error={stats.error} onRetry={stats.reload} />
  if (!stats.data) return <Loading />
  const s = stats.data
  const net = Number(s.revenue) - Number(s.expenses)
  const net12 = Number(s.revenue_12m) - Number(s.expenses_12m)
  const recurring = Number(s.subs_monthly) + Number(s.hosting_monthly)
  const hour = new Date().getHours()

  return (
    <div className="animate-in space-y-6">
      <PageHeader
        title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${user?.display_name?.split(' ')[0] ?? ''}`}
        description={`${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · All figures in ${b}, converted at the rate on each transaction date.`}
      />
      {s.unconverted > 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-[12.5px]">
          <AlertTriangle className="size-4 text-warn" />{s.unconverted} transaction(s) have no exchange rate to {b} and are left out of totals.
          <Link to="/settings" className="link">Add rates</Link>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Clients" icon={<Users className="size-3.5" />} value={s.clients} sub={`${s.active_clients} active · ${s.inactive_clients} inactive · ${s.prospects} prospects`} />
        <Stat label="Projects" icon={<FolderKanban className="size-3.5" />} value={s.projects} sub={`${s.active_projects} active · ${s.completed_projects} completed`} />
        <Stat label="Sites & apps" icon={<AppWindow className="size-3.5" />} value={s.apps} sub={`${s.apps_live} in production`} />
        <Stat label="Domains" icon={<Globe className="size-3.5" />} value={s.domains} sub={s.domains_attention ? <span className="text-warn">{s.domains_attention} need attention</span> : 'All healthy'} />
        <Stat label="Maintenance" icon={<Wrench className="size-3.5" />} value={s.contracts} sub={`${money(s.contract_mrr, b)}/mo recurring`} />
        <Stat label="Outstanding" icon={<Receipt className="size-3.5" />} value={money(s.outstanding, b, { compact: true })} tone={s.overdue_count ? 'warn' : undefined}
          sub={s.overdue_count ? <span className="text-bad">{s.overdue_count} overdue · {money(s.overdue_amount, b)}</span> : 'Nothing overdue'} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total revenue" icon={<CircleDollarSign className="size-3.5" />} value={money(s.revenue, b)} sub={`${money(s.revenue_12m, b)} last 12 months`} />
        <Stat label="Total expenses" icon={<Wallet className="size-3.5" />} value={money(s.expenses, b)} sub={`${money(s.expenses_12m, b)} last 12 months`} />
        <Stat label="Net profit" icon={<TrendingUp className="size-3.5" />} value={money(net, b)} tone={net >= 0 ? 'ok' : 'bad'} sub={`${money(net12, b)} last 12 months`} />
        <Stat label="Recurring costs" icon={<Repeat className="size-3.5" />} value={`${money(recurring, b)}/mo`} sub={`Subscriptions ${money(s.subs_monthly, b)} · hosting ${money(s.hosting_monthly, b)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card title="Revenue, expenses and profit · last 12 months" actions={<Link to="/finance" className="text-[12px] text-muted hover:text-fg">Finance overview</Link>}>
          {monthly.data ? <MonthlyChart currency={b} data={monthly.data.map((m) => ({ month: m.month, income: Number(m.income), expense: Number(m.expense) }))} /> : <Loading />}
        </Card>
        <Card title="Needs attention" pad={false} actions={<Link to="/reminders" className="text-[12px] text-muted hover:text-fg">All reminders</Link>}>
          <div className="max-h-[300px] overflow-y-auto"><ReminderList limit={10} /></div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card title="Revenue by client · 12 months">
          <BarList currency={b} items={(byClient.data ?? []).map((c) => ({ label: c.name, value: Number(c.value ?? 0), href: `/clients/${c.id}` }))} />
        </Card>
        <Card title="Project profitability" pad={false} className="xl:col-span-2">
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-line"><th className="th">Project</th><th className="th">Status</th><th className="th text-right">Received</th><th className="th text-right">Cost</th><th className="th text-right">Profit</th><th className="th text-right">Margin</th></tr></thead>
            <tbody>
              {(profit.data ?? []).map((p) => {
                const rec = Number(p.received_base ?? 0), pr = Number(p.profit ?? 0)
                return (
                  <tr key={p.id} className="border-b border-line/60 last:border-0 hover:bg-hover/50">
                    <td className="td"><Link to={`/projects/${p.id}`} className="font-medium hover:text-accent-strong">{p.name}</Link><div className="text-[11.5px] text-faint">{p.client}</div></td>
                    <td className="td"><Badge value={p.status} /></td>
                    <td className="td text-right tabular-nums">{money(rec, b)}</td>
                    <td className="td text-right tabular-nums text-muted">{money(p.actual_cost_base, b)}</td>
                    <td className={cx('td text-right tabular-nums', pr < 0 ? 'text-bad' : 'text-ok')}>{money(pr, b)}</td>
                    <td className="td text-right tabular-nums text-muted">{rec ? `${Math.round((pr / rec) * 100)}%` : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Recent projects" pad={false} actions={<Link to="/projects" className="text-[12px] text-muted hover:text-fg">All</Link>}>
          <ul className="divide-y divide-line/60">
            {(recent.data?.projects ?? []).map((p: any) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1"><Link to={`/projects/${p.id}`} className="block truncate text-[13px] hover:text-accent-strong">{p.name}</Link><div className="truncate text-[11.5px] text-faint">{p.client} · due {fmtDate(p.due_date)}</div></div>
                <Progress value={p.progress} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Recently added clients" pad={false} actions={<Link to="/clients" className="text-[12px] text-muted hover:text-fg">All</Link>}>
          <ul className="divide-y divide-line/60">
            {(recent.data?.clients ?? []).map((c: any) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex size-7 items-center justify-center rounded-full bg-raised text-[11px] font-semibold ring-1 ring-line">{c.name[0]}</div>
                <div className="min-w-0 flex-1"><Link to={`/clients/${c.id}`} className="block truncate text-[13px] hover:text-accent-strong">{c.name}</Link><div className="text-[11.5px] text-faint">Onboarded {fmtDate(c.onboarded_on)}</div></div>
                <Badge value={c.status} />
              </li>
            ))}
          </ul>
          {!!recent.data?.dormant?.length && (
            <div className="border-t border-line px-4 py-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">Active, but quiet for 90 days</div>
              <div className="flex flex-wrap gap-1.5">{recent.data.dormant.map((c: any) => <Link key={c.id} to={`/clients/${c.id}`} className="rounded-md border border-line px-2 py-0.5 text-[12px] text-muted hover:text-fg">{c.name}</Link>)}</div>
            </div>
          )}
        </Card>
        <Card title="Activity" pad={false} actions={<Link to="/activity" className="text-[12px] text-muted hover:text-fg">Full log</Link>}>
          <div className="max-h-[360px] overflow-y-auto"><ActivityList limit={15} compact /></div>
        </Card>
      </div>
      <p className="text-center text-[11px] text-faint">Updated {timeAgo(new Date())}</p>
    </div>
  )
}
