import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Ban, CreditCard, Pencil, Plus, Printer, Send, Trash2 } from 'lucide-react'
import { friendlyError, one, q, tx, type Stmt } from '../lib/db'
import { refOptions } from '../lib/crud'
import { useAsync, useSettings } from '../lib/hooks'
import { addDays, fmtDate, humanize, isoDate, money, today } from '../lib/format'
import { CURRENCIES } from '../resources'
import { Badge, Button, Card, DemoTag, ErrorNote, FormField, IconButton, Loading, Modal, Notice, PageHeader, useConfirm, useToast } from '../components/ui'

interface Item { description: string; quantity: string; unit_price: string }
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Mirrors the invoice_summary view so the editor shows exactly what the database will compute. */
export function computeTotals(items: Item[], discountType: string, discountValue: number, taxRate: number) {
  const subtotal = r2(items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0))
  const discount = discountType === 'percent' ? r2(subtotal * discountValue / 100) : discountType === 'fixed' ? Math.min(discountValue, subtotal) : 0
  const tax = r2((subtotal - discount) * taxRate / 100)
  return { subtotal, discount, tax, total: r2(subtotal - discount + tax) }
}

export function InvoiceEditor() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast()
  const { settings } = useSettings()
  const [v, setV] = useState({
    client_id: sp.get('client') ?? '', project_id: sp.get('project') ?? '', contract_id: '',
    issue_date: today(), due_date: addDays(settings.payment_terms_days ?? 14), currency: settings.base_currency,
    status: 'draft', discount_type: 'none', discount_value: '0', tax_rate: String(settings.default_tax_rate ?? 0), tax_label: 'Tax',
    notes: '', terms: `Payment due within ${settings.payment_terms_days ?? 14} days.`,
  })
  const [items, setItems] = useState<Item[]>([{ description: '', quantity: '1', unit_price: '' }])
  const [paid, setPaid] = useState(0)
  const [number, setNumber] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(!id)

  const clients = useAsync(() => refOptions('clients'), [])
  const projects = useAsync(() => (v.client_id ? refOptions('projects', { field: 'client_id', value: v.client_id }) : Promise.resolve([])), [v.client_id])
  const contracts = useAsync(() => (v.client_id ? refOptions('maintenance', { field: 'client_id', value: v.client_id }) : Promise.resolve([])), [v.client_id])

  useEffect(() => {
    if (!id) {
      // new invoice for a project: default the currency to the project's
      if (v.project_id) one('select currency from projects where id = $1', [v.project_id]).then((p) => p && setV((x) => ({ ...x, currency: p.currency.trim() })))
      return
    }
    Promise.all([
      one('select * from invoice_summary where id = $1', [id]),
      q('select description, quantity::text, unit_price::text from invoice_items where invoice_id = $1 order by sort_order', [id]),
    ]).then(([inv, its]) => {
      if (!inv) return setErr('Invoice not found.')
      setNumber(inv.number)
      setPaid(Number(inv.amount_paid))
      setV({
        client_id: inv.client_id, project_id: inv.project_id ?? '', contract_id: inv.contract_id ?? '', issue_date: isoDate(inv.issue_date), due_date: isoDate(inv.due_date),
        currency: inv.currency, status: inv.status, discount_type: inv.discount_type, discount_value: String(inv.discount_value), tax_rate: String(inv.tax_rate),
        tax_label: inv.tax_label, notes: inv.notes ?? '', terms: inv.terms ?? '',
      })
      setItems(its.length ? (its as Item[]) : [{ description: '', quantity: '1', unit_price: '' }])
      setLoaded(true)
    }).catch((e) => setErr(friendlyError(e)))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const t = useMemo(() => computeTotals(items, v.discount_type, Number(v.discount_value || 0), Number(v.tax_rate || 0)), [items, v.discount_type, v.discount_value, v.tax_rate])
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value })
  const setItem = (i: number, k: keyof Item, val: string) => setItems(items.map((it, j) => (j === i ? { ...it, [k]: val } : it)))

  async function save() {
    const valid = items.filter((i) => i.description.trim())
    if (!v.client_id) return setErr('Choose a client.')
    if (!valid.length) return setErr('Add at least one line item.')
    for (const i of valid) {
      if (!(Number(i.quantity) > 0)) return setErr(`Quantity must be greater than 0 (“${i.description}”).`)
      if (!/^\d+(\.\d{1,2})?$/.test(i.unit_price.trim())) return setErr(`Enter a price with up to 2 decimals (“${i.description}”).`)
    }
    if (v.due_date < v.issue_date) return setErr('Due date must be on or after the issue date.')
    if (v.discount_type === 'percent' && Number(v.discount_value) > 100) return setErr('A percentage discount cannot exceed 100.')
    if (t.total < paid) return setErr(`The new total (${money(t.total, v.currency)}) is less than the ${money(paid, v.currency)} already paid.`)
    setSaving(true); setErr('')
    const invId = id ?? crypto.randomUUID()
    const head = [v.client_id, v.project_id || null, v.contract_id || null, v.issue_date, v.due_date, v.currency, v.status,
      v.discount_type, v.discount_value || '0', v.tax_rate || '0', v.tax_label || 'Tax', v.notes || null, v.terms || null]
    const stmts: Stmt[] = id
      ? [[`update invoices set client_id=$2, project_id=$3, contract_id=$4, issue_date=$5, due_date=$6, currency=$7, status=$8,
            discount_type=$9, discount_value=$10, tax_rate=$11, tax_label=$12, notes=$13, terms=$14,
            sent_at = case when $8 = 'sent' and sent_at is null then now() else sent_at end where id=$1`, [invId, ...head]],
         ['delete from invoice_items where invoice_id = $1', [invId]]]
      : [[`insert into invoices (id, number, client_id, project_id, contract_id, issue_date, due_date, currency, status,
            discount_type, discount_value, tax_rate, tax_label, notes, terms, sent_at)
          values ($1, next_invoice_number(), $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, case when $8 = 'sent' then now() end)`, [invId, ...head]]]
    valid.forEach((i, n) => stmts.push(['insert into invoice_items (invoice_id, description, quantity, unit_price, sort_order) values ($1,$2,$3,$4,$5)',
      [invId, i.description.trim(), i.quantity, i.unit_price.trim(), n]]))
    try {
      await tx(stmts)
      toast.ok(id ? 'Invoice saved' : 'Invoice created')
      nav(`/finance/invoices/${invId}`)
    } catch (e) { setErr(friendlyError(e)) } finally { setSaving(false) }
  }

  if (!loaded) return err ? <ErrorNote error={err} /> : <Loading />
  return (
    <div className="animate-in mx-auto max-w-5xl">
      <Link to={id ? `/finance/invoices/${id}` : '/finance/invoices'} className="mb-3 inline-flex items-center gap-1 text-[12px] text-muted hover:text-fg"><ArrowLeft className="size-3.5" />Back</Link>
      <PageHeader title={id ? `Edit ${number}` : 'New invoice'} description={id ? undefined : 'The number is assigned when you save.'}
        actions={<><Button variant="ghost" onClick={() => nav(-1)}>Cancel</Button><Button variant="primary" loading={saving} onClick={save}>{id ? 'Save invoice' : 'Create invoice'}</Button></>} />
      {err && <div className="mb-4"><Notice tone="warn">{err}</Notice></div>}
      {paid > 0 && <div className="mb-4"><Notice>{money(paid, v.currency)} has already been paid on this invoice. The currency can’t be changed and the total can’t go below that amount.</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card title="Bill to">
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Client" required>
                <select className="input" value={v.client_id} onChange={(e) => setV({ ...v, client_id: e.target.value, project_id: '', contract_id: '' })}>
                  <option value="">Select…</option>{clients.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </FormField>
              <FormField label="Project"><select className="input" value={v.project_id} onChange={set('project_id')}><option value="">—</option>{projects.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></FormField>
              <FormField label="Maintenance contract"><select className="input" value={v.contract_id} onChange={set('contract_id')}><option value="">—</option>{contracts.data?.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></FormField>
            </div>
          </Card>
          <Card title="Line items" pad={false}>
            <table className="w-full text-[13px]">
              <thead><tr className="border-b border-line"><th className="th">Description</th><th className="th w-24 text-right">Qty</th><th className="th w-32 text-right">Unit price</th><th className="th w-32 text-right">Amount</th><th className="w-10" /></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} className="border-b border-line/60">
                    <td className="px-3 py-2"><input className="input" value={it.description} placeholder="Service or deliverable" onChange={(e) => setItem(i, 'description', e.target.value)} /></td>
                    <td className="px-3 py-2"><input className="input text-right" inputMode="decimal" value={it.quantity} onChange={(e) => setItem(i, 'quantity', e.target.value)} /></td>
                    <td className="px-3 py-2"><input className="input text-right" inputMode="decimal" value={it.unit_price} placeholder="0.00" onChange={(e) => setItem(i, 'unit_price', e.target.value)} /></td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted">{money(r2(Number(it.quantity || 0) * Number(it.unit_price || 0)), v.currency)}</td>
                    <td className="pr-2"><IconButton label="Remove line" disabled={items.length === 1} onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></IconButton></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="p-3"><Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setItems([...items, { description: '', quantity: '1', unit_price: '' }])}>Add line</Button></div>
          </Card>
          <Card title="Notes & terms">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Notes to client"><textarea className="input" rows={3} value={v.notes} onChange={set('notes')} /></FormField>
              <FormField label="Payment terms"><textarea className="input" rows={3} value={v.terms} onChange={set('terms')} /></FormField>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Details">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Issue date"><input type="date" className="input" value={v.issue_date} onChange={set('issue_date')} /></FormField>
                <FormField label="Due date"><input type="date" className="input" value={v.due_date} onChange={set('due_date')} /></FormField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Currency"><select className="input" value={v.currency} disabled={paid > 0} onChange={set('currency')}>{[...new Set([v.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}</select></FormField>
                <FormField label="Status"><select className="input" value={v.status} onChange={set('status')}><option value="draft">Draft</option><option value="sent">Sent</option>{id && <option value="cancelled">Cancelled</option>}</select></FormField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Discount"><select className="input" value={v.discount_type} onChange={set('discount_type')}><option value="none">None</option><option value="percent">Percent</option><option value="fixed">Fixed amount</option></select></FormField>
                <FormField label={v.discount_type === 'percent' ? 'Discount %' : 'Discount amount'}><input className="input" inputMode="decimal" disabled={v.discount_type === 'none'} value={v.discount_value} onChange={set('discount_value')} /></FormField>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Tax label"><input className="input" value={v.tax_label} onChange={set('tax_label')} /></FormField>
                <FormField label="Tax rate %"><input className="input" inputMode="decimal" value={v.tax_rate} onChange={set('tax_rate')} /></FormField>
              </div>
            </div>
          </Card>
          <Card title="Totals">
            <Totals t={t} currency={v.currency} taxLabel={v.tax_label} taxRate={v.tax_rate} paid={paid} />
          </Card>
        </div>
      </div>
    </div>
  )
}

function Totals({ t, currency, taxLabel, taxRate, paid }: { t: ReturnType<typeof computeTotals>; currency: string; taxLabel: string; taxRate: string | number; paid: number }) {
  const row = (l: string, val: number, cls = '') => <div className={`flex justify-between py-1 ${cls}`}><span className="print-muted text-muted">{l}</span><span className="tabular-nums">{money(val, currency)}</span></div>
  return (
    <div className="text-[13px]">
      {row('Subtotal', t.subtotal)}
      {t.discount > 0 && row('Discount', -t.discount)}
      {Number(taxRate) > 0 && row(`${taxLabel} (${Number(taxRate)}%)`, t.tax)}
      <div className="my-1.5 h-px bg-line" />
      {row('Total', t.total, 'text-[15px] font-semibold')}
      {row('Paid', paid)}
      {row('Balance due', Math.max(t.total - paid, 0), 'font-semibold')}
    </div>
  )
}

export function InvoiceView() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const { settings } = useSettings()
  const [paying, setPaying] = useState(false)
  const inv = useAsync(async () => {
    const [i, items, pays, biz, client] = await Promise.all([
      one('select * from invoice_summary where id = $1', [id]),
      q('select * from invoice_items where invoice_id = $1 order by sort_order', [id]),
      q('select * from payments where invoice_id = $1 order by paid_on', [id]),
      one('select * from business_settings limit 1'),
      one('select c.* from clients c join invoices i on i.client_id = c.id where i.id = $1', [id]),
    ])
    return { i, items, pays, biz, client }
  }, [id])

  if (inv.error) return <ErrorNote error={inv.error} onRetry={inv.reload} />
  if (!inv.data) return <Loading />
  const { i, items, pays, biz, client } = inv.data
  if (!i) return <ErrorNote error="Invoice not found." />
  const t = { subtotal: Number(i.subtotal), discount: Number(i.discount_amount), tax: Number(i.tax_amount), total: Number(i.total) }

  async function setStatus(status: 'sent' | 'cancelled') {
    if (status === 'cancelled' && !(await confirm({ title: `Cancel ${i!.number}?`, body: 'It stays on record, marked cancelled, and is excluded from outstanding balances.', confirm: 'Cancel invoice', danger: true }))) return
    try {
      await tx([[`update invoices set status = $2, sent_at = case when $2 = 'sent' then coalesce(sent_at, now()) else sent_at end where id = $1`, [id, status]]])
      toast.ok(status === 'sent' ? 'Marked as sent' : 'Invoice cancelled'); inv.reload()
    } catch (e) { toast.error(friendlyError(e)) }
  }
  async function del() {
    if (!(await confirm({ title: `Delete ${i!.number}?`, danger: true, confirm: 'Delete permanently', body: 'This removes the invoice and its line items. Invoices with payments cannot be deleted; cancel them instead.' }))) return
    try { await tx([['delete from invoices where id = $1', [id]]]); toast.ok('Invoice deleted'); nav('/finance/invoices') } catch (e) { toast.error(friendlyError(e)) }
  }
  async function delPayment(pid: string) {
    if (!(await confirm({ title: 'Delete this payment?', danger: true, confirm: 'Delete', body: 'The matching ledger transaction is removed too.' }))) return
    try { await tx([['delete from payments where id = $1', [pid]]]); toast.ok('Payment deleted'); inv.reload() } catch (e) { toast.error(friendlyError(e)) }
  }

  return (
    <div className="animate-in mx-auto max-w-4xl">
      <Link to="/finance/invoices" className="mb-3 inline-flex items-center gap-1 text-[12px] text-muted hover:text-fg no-print"><ArrowLeft className="size-3.5" />Invoices</Link>
      <PageHeader title={<span className="inline-flex items-center gap-2 font-mono">{i.number}{i.is_demo && <DemoTag />}<Badge value={i.effective_status} /></span>}
        description={<>{i.client_name}{i.project_name && <> · {i.project_name}</>}</>}
        actions={<>
          {i.status === 'draft' && <Button icon={<Send className="size-3.5" />} onClick={() => setStatus('sent')}>Mark sent</Button>}
          {i.effective_status !== 'cancelled' && Number(i.balance) > 0 && i.status !== 'draft' && <Button variant="primary" icon={<CreditCard className="size-3.5" />} onClick={() => setPaying(true)}>Record payment</Button>}
          <Button icon={<Printer className="size-3.5" />} onClick={() => window.print()}>Print / PDF</Button>
          {i.status !== 'cancelled' && <Button icon={<Pencil className="size-3.5" />} onClick={() => nav(`/finance/invoices/${id}/edit`)}>Edit</Button>}
          {i.status !== 'cancelled' && <IconButton label="Cancel invoice" onClick={() => setStatus('cancelled')}><Ban className="size-4" /></IconButton>}
          {!pays.length && <IconButton label="Delete invoice" onClick={del} className="hover:text-bad"><Trash2 className="size-4" /></IconButton>}
        </>} />

      <article className="print-area card p-8 sm:p-10">
        <header className="flex flex-wrap justify-between gap-6">
          <div>
            <div className="text-[18px] font-semibold">{biz?.business_name}</div>
            <div className="print-muted mt-1 whitespace-pre-line text-[12.5px] text-muted">{[biz?.legal_name, biz?.address, biz?.email, biz?.phone, biz?.tax_id && `Tax ID: ${biz.tax_id}`].filter(Boolean).join('\n')}</div>
          </div>
          <div className="text-right">
            <div className="text-[26px] font-light tracking-tight">INVOICE</div>
            <div className="font-mono text-[13px]">{i.number}</div>
            <div className="print-muted mt-2 text-[12.5px] text-muted">Issued {fmtDate(i.issue_date)}<br />Due {fmtDate(i.due_date)}</div>
          </div>
        </header>
        <div className="mt-8">
          <div className="print-muted text-[11px] font-semibold uppercase tracking-wider text-faint">Bill to</div>
          <div className="mt-1 font-medium">{client?.business_name || client?.name}</div>
          <div className="print-muted whitespace-pre-line text-[12.5px] text-muted">{[client?.contact_person, client?.address, client?.email].filter(Boolean).join('\n')}</div>
        </div>
        <table className="mt-8 w-full text-[13px]">
          <thead><tr className="border-b border-line-strong"><th className="th pl-0">Description</th><th className="th text-right">Qty</th><th className="th text-right">Unit price</th><th className="th pr-0 text-right">Amount</th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-line/60">
                <td className="py-2.5 pr-3">{it.description}</td>
                <td className="py-2.5 text-right tabular-nums">{Number(it.quantity)}</td>
                <td className="py-2.5 text-right tabular-nums">{money(it.unit_price, i.currency)}</td>
                <td className="py-2.5 text-right tabular-nums">{money(Number(it.quantity) * Number(it.unit_price), i.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 flex justify-end"><div className="w-72"><Totals t={t} currency={i.currency} taxLabel={i.tax_label} taxRate={i.tax_rate} paid={Number(i.amount_paid)} /></div></div>
        {(i.notes || i.terms) && (
          <div className="print-muted mt-8 grid gap-4 border-t border-line pt-4 text-[12.5px] text-muted sm:grid-cols-2">
            {i.notes && <div><div className="mb-1 font-medium text-fg">Notes</div><div className="whitespace-pre-line">{i.notes}</div></div>}
            {i.terms && <div><div className="mb-1 font-medium text-fg">Terms</div><div className="whitespace-pre-line">{i.terms}</div></div>}
          </div>
        )}
        {biz?.invoice_footer && <div className="print-muted mt-8 text-center text-[12px] text-faint">{biz.invoice_footer}</div>}
      </article>

      <div className="mt-4 no-print">
        <Card title="Payment history" pad={false}>
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-line"><th className="th">Date</th><th className="th">Method</th><th className="th">Reference</th><th className="th text-right">Amount</th><th className="w-10" /></tr></thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.id} className="group border-b border-line/60 last:border-0">
                  <td className="td tabular-nums">{fmtDate(p.paid_on)}</td><td className="td text-muted">{humanize(p.method)}</td>
                  <td className="td font-mono text-[12px] text-muted">{p.reference ?? '—'}</td><td className="td text-right tabular-nums">{money(p.amount, p.currency)}</td>
                  <td className="pr-2"><IconButton label="Delete payment" className="opacity-0 group-hover:opacity-100 hover:text-bad" onClick={() => delPayment(p.id)}><Trash2 className="size-3.5" /></IconButton></td>
                </tr>
              ))}
              {!pays.length && <tr><td colSpan={5} className="td text-center text-faint">No payments yet.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
      <PaymentModal open={paying} onClose={() => setPaying(false)} invoice={i} base={settings.base_currency} onSaved={() => { setPaying(false); inv.reload() }} />
    </div>
  )
}

function PaymentModal({ open, onClose, invoice: i, onSaved }: { open: boolean; onClose: () => void; invoice: Record<string, any>; base: string; onSaved: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ amount: '', paid_on: today(), method: 'bank_transfer', reference: '', category: 'project_payment', notes: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setV((x) => ({ ...x, amount: String(i.balance), category: i.contract_id ? 'maintenance' : 'project_payment' })); setErr('') } }, [open, i.balance, i.contract_id])
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
  async function save() {
    if (!/^\d+(\.\d{1,2})?$/.test(v.amount) || Number(v.amount) <= 0) return setErr('Enter an amount greater than 0 with up to 2 decimals.')
    if (Number(v.amount) > Number(i.balance)) return setErr(`That is more than the ${money(i.balance, i.currency)} balance.`)
    setBusy(true); setErr('')
    try {
      await tx([[`insert into payments (invoice_id, client_id, project_id, amount, currency, paid_on, method, reference, category, notes)
                  values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [i.id, i.client_id, i.project_id, v.amount, i.currency, v.paid_on, v.method, v.reference || null, v.category, v.notes || null]]])
      toast.ok('Payment recorded'); onSaved()
    } catch (e) { setErr(friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title={`Record payment · ${i.number}`} width="max-w-md"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Record payment</Button></>}>
      <div className="space-y-3">
        {err && <Notice tone="warn">{err}</Notice>}
        <div className="grid grid-cols-2 gap-3">
          <FormField label={`Amount (${i.currency})`} required hint={`Balance ${money(i.balance, i.currency)}`}><input className="input" inputMode="decimal" value={v.amount} onChange={set('amount')} /></FormField>
          <FormField label="Paid on" required><input type="date" className="input" value={v.paid_on} onChange={set('paid_on')} /></FormField>
          <FormField label="Method"><select className="input" value={v.method} onChange={set('method')}>{['bank_transfer', 'card', 'paypal', 'stripe', 'cash', 'mobile_money', 'crypto', 'cheque', 'other'].map((m) => <option key={m} value={m}>{humanize(m)}</option>)}</select></FormField>
          <FormField label="Revenue category"><select className="input" value={v.category} onChange={set('category')}>{['project_payment', 'development_fee', 'maintenance', 'hosting_management', 'domain_management', 'other_service'].map((m) => <option key={m} value={m}>{humanize(m)}</option>)}</select></FormField>
        </div>
        <FormField label="Reference"><input className="input" value={v.reference} onChange={set('reference')} placeholder="Bank ref, Stripe charge ID…" /></FormField>
        <FormField label="Notes"><input className="input" value={v.notes} onChange={set('notes')} /></FormField>
      </div>
    </Modal>
  )
}
