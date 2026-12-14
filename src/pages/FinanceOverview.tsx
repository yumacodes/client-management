import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, Printer } from 'lucide-react'
import { q } from '../lib/db'
import { useAsync, useSettings } from '../lib/hooks'
import { fmtDate, humanize, isoDate, money } from '../lib/format'
import { BarList, MonthlyChart } from '../components/Charts'
import { Badge, Button, Card, ErrorNote, Loading, PageHeader, Stat, cx } from '../components/ui'

export function fiscalRange(startMonth: number, fyStartYear: number) {
  const from = new Date(fyStartYear, startMonth - 1, 1)
  const to = new Date(fyStartYear + 1, startMonth - 1, 0)
  return { from: isoDate(from), to: isoDate(to) }
}
export function currentFiscalYear(startMonth: number) {
  const now = new Date()
  return now.getMonth() + 1 >= startMonth ? now.getFullYear() : now.getFullYear() - 1
}
export const fyLabel = (startMonth: number, y: number) => (startMonth === 1 ? `${y}` : `FY ${y}/${String(y + 1).slice(2)}`)

export function FinanceOverview() {
  const { settings } = useSettings()
  const b = settings.base_currency
  const sm = settings.fiscal_year_start_month || 1
  const [fy, setFy] = useState(currentFiscalYear(sm))
  const { from, to } = fiscalRange(sm, fy)

  const data = useAsync(async () => {
    const [summary, monthly, byCat, byClient, outstanding, recurring] = await Promise.all([
      q(`select
           coalesce(sum(to_base(amount, currency, occurred_on)) filter (where kind = 'income'), 0) as income,
           coalesce(sum(to_base(amount, currency, occurred_on)) filter (where kind = 'expense'), 0) as expense,
           count(*) filter (where to_base(amount, currency, occurred_on) is null)::int as unconverted,
           count(*) filter (where kind = 'income')::int as income_count,
           count(*) filter (where kind = 'expense')::int as expense_count
         from financial_transactions where status = 'completed' and occurred_on between $1 and $2`, [from, to]),
      q(`select to_char(m, 'YYYY-MM-DD') as month, coalesce(f.income_base, 0) as income, coalesce(f.expense_base, 0) as expense
         from generate_series($1::date, $2::date, interval '1 month') m left join monthly_finance f on f.month = m::date order by m`, [from, to]),
      q(`select kind, category, sum(to_base(amount, currency, occurred_on)) as total, count(*)::int as n
         from financial_transactions where status = 'completed' and occurred_on between $1 and $2
         group by kind, category order by total desc nulls last`, [from, to]),
      q(`select c.id, c.name,
           coalesce(sum(to_base(t.amount, t.currency, t.occurred_on)) filter (where t.kind = 'income'), 0) as income,
           coalesce(sum(to_base(t.amount, t.currency, t.occurred_on)) filter (where t.kind = 'expense'), 0) as expense
         from clients c join financial_transactions t on t.client_id = c.id and t.status = 'completed' and t.occurred_on between $1 and $2
         group by c.id, c.name order by income desc`, [from, to]),
      q(`select id, number, client_id, client_name, due_date, balance, currency, effective_status, to_base(balance, currency, issue_date) as balance_base
         from invoice_summary where effective_status in ('sent','partially_paid','overdue') order by due_date`),
      q(`select 'subscription' as src, id, name, cost as amount, currency, billing_cycle as cycle, next_renewal_on as next,
                monthly_equivalent(to_base(cost, currency, current_date), billing_cycle) as monthly_base
           from subscriptions where status in ('active','trial')
         union all
         select 'hosting', id, name, monthly_cost, currency, billing_cycle, next_billing_on,
                to_base(case billing_cycle when 'annual' then round(monthly_cost/12,2) when 'quarterly' then round(monthly_cost/3,2) when 'free' then 0 else monthly_cost end, currency, current_date)
           from hosting_accounts where status in ('active','trial') and billed_to = 'agency'
         order by monthly_base desc nulls last`),
    ])
    return { summary: summary[0], monthly, byCat, byClient, outstanding, recurring }
  }, [from, to])

  if (data.error) return <ErrorNote error={data.error} onRetry={data.reload} />
  const d = data.data
  const years = Array.from({ length: 6 }, (_, i) => currentFiscalYear(sm) - i)
  const net = d ? Number(d.summary.income) - Number(d.summary.expense) : 0
  const margin = d && Number(d.summary.income) > 0 ? Math.round((net / Number(d.summary.income)) * 100) : null

  return (
    <div className="animate-in space-y-5">
      <PageHeader icon={<LineChart className="size-4" />} title="Finance overview"
        description={`${fmtDate(from)} – ${fmtDate(to)} · reporting currency ${b}`}
        actions={<>
          <select className="input w-auto" value={fy} onChange={(e) => setFy(Number(e.target.value))} aria-label="Financial year">
            {years.map((y) => <option key={y} value={y}>{fyLabel(sm, y)}</option>)}
          </select>
          <Button icon={<Printer className="size-3.5" />} onClick={() => window.print()}>Print</Button>
        </>} />
      {!d ? <Loading /> : (
        <div className="print-area space-y-5">
          {d.summary.unconverted > 0 && <p className="text-[12.5px] text-warn">{d.summary.unconverted} transaction(s) lack an exchange rate and are excluded.</p>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Income" value={money(d.summary.income, b)} sub={`${d.summary.income_count} transactions`} tone="ok" />
            <Stat label="Expenses" value={money(d.summary.expense, b)} sub={`${d.summary.expense_count} transactions`} />
            <Stat label="Net profit" value={money(net, b)} tone={net >= 0 ? 'ok' : 'bad'} sub={margin !== null ? `${margin}% margin` : undefined} />
            <Stat label="Outstanding now" value={money(d.outstanding.reduce((s, i) => s + Number(i.balance_base ?? 0), 0), b)} tone="warn" sub={`${d.outstanding.length} open invoices`} />
          </div>
          <Card title="Monthly profit and loss">
            <MonthlyChart currency={b} data={d.monthly.map((m) => ({ month: m.month, income: Number(m.income), expense: Number(m.expense) }))} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Profit and loss statement" pad={false}>
              <table className="w-full text-[13px]">
                <tbody>
                  <tr className="border-b border-line bg-white/[0.02]"><td className="td font-medium" colSpan={2}>Revenue</td></tr>
                  {d.byCat.filter((c) => c.kind === 'income').map((c) => <PlRow key={c.category} label={humanize(c.category)} v={money(c.total, b)} />)}
                  <PlRow label="Total revenue" v={money(d.summary.income, b)} strong />
                  <tr className="border-b border-line bg-white/[0.02]"><td className="td font-medium" colSpan={2}>Expenses</td></tr>
                  {d.byCat.filter((c) => c.kind === 'expense').map((c) => <PlRow key={c.category} label={humanize(c.category)} v={money(c.total, b)} />)}
                  <PlRow label="Total expenses" v={money(d.summary.expense, b)} strong />
                  <tr><td className="td font-semibold">Net profit</td><td className={cx('td text-right font-semibold tabular-nums', net >= 0 ? 'text-ok' : 'text-bad')}>{money(net, b)}</td></tr>
                </tbody>
              </table>
            </Card>
            <div className="space-y-4">
              <Card title="Expenses by category">
                <BarList currency={b} items={d.byCat.filter((c) => c.kind === 'expense').map((c) => ({ label: humanize(c.category), value: Number(c.total ?? 0), sub: `${c.n}×` }))} />
              </Card>
              <Card title="Client revenue in period">
                <BarList currency={b} items={d.byClient.map((c) => ({ label: c.name, value: Number(c.income), href: `/clients/${c.id}`, sub: Number(c.expense) ? `− ${money(c.expense, b)} costs` : undefined }))} />
              </Card>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Outstanding invoices" pad={false} actions={<Link to="/finance/invoices" className="text-[12px] text-muted hover:text-fg no-print">All invoices</Link>}>
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-line"><th className="th">Invoice</th><th className="th">Client</th><th className="th">Due</th><th className="th text-right">Balance</th></tr></thead>
                <tbody>
                  {d.outstanding.map((i) => (
                    <tr key={i.id} className="border-b border-line/60 last:border-0">
                      <td className="td"><Link className="font-mono text-[12px] hover:text-accent-strong" to={`/finance/invoices/${i.id}`}>{i.number}</Link> <Badge value={i.effective_status} /></td>
                      <td className="td"><Link className="hover:text-accent-strong" to={`/clients/${i.client_id}`}>{i.client_name}</Link></td>
                      <td className="td tabular-nums">{fmtDate(i.due_date)}</td>
                      <td className="td text-right tabular-nums">{money(i.balance, i.currency)}</td>
                    </tr>
                  ))}
                  {!d.outstanding.length && <tr><td className="td text-center text-faint" colSpan={4}>All invoices are settled.</td></tr>}
                </tbody>
              </table>
            </Card>
            <Card title={`Recurring expenses · ${money(d.recurring.reduce((s, r) => s + Number(r.monthly_base ?? 0), 0), b)}/mo`} pad={false}>
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-line"><th className="th">Name</th><th className="th">Cycle</th><th className="th">Next</th><th className="th text-right">Per month</th></tr></thead>
                <tbody>
                  {d.recurring.map((r) => (
                    <tr key={r.src + r.id} className="border-b border-line/60 last:border-0">
                      <td className="td"><Link className="hover:text-accent-strong" to={`/${r.src === 'hosting' ? 'hosting' : 'subscriptions'}/${r.id}`}>{r.name}</Link></td>
                      <td className="td text-muted">{humanize(r.cycle)}</td>
                      <td className="td tabular-nums">{fmtDate(r.next)}</td>
                      <td className="td text-right tabular-nums">{money(r.monthly_base, b)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

const PlRow = ({ label, v, strong }: { label: string; v: string; strong?: boolean }) => (
  <tr className="border-b border-line/60"><td className={cx('td', strong ? 'font-medium' : 'pl-6 text-muted')}>{label}</td><td className={cx('td text-right tabular-nums', strong && 'font-medium')}>{v}</td></tr>
)
