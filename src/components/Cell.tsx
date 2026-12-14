import { Link } from 'react-router-dom'
import { Check, ExternalLink, Minus } from 'lucide-react'
import type { Field, Resource } from '../resources/types'
import { resources } from '../resources'
import { daysFromToday, fmtDate, fmtDateTime, humanize, money, num, relDays, timeAgo } from '../lib/format'
import { Badge, Progress, cx } from './ui'

const DUE_FIELDS = new Set(['due_date', 'expires_on', 'next_billing_on', 'next_renewal_on', 'renewal_date', 'ssl_expires_on', 'end_date'])
const DONE_STATUS = new Set(['completed', 'paid', 'cancelled', 'expired', 'archived', 'transferred'])

export const detailHref = (r: Resource, id: string) => (r.detailPath ? r.detailPath(id) : `${r.path}/${id}`)

export function moneyCurrency(f: Field, row: Record<string, any>, base: string) {
  if (f.currencyField === '__base') return base
  if (f.currencyField === '__none') return row.currency ?? base
  return row[f.currencyField ?? 'currency'] ?? base
}

export function Cell({ field: f, row, base }: { field: Field; row: Record<string, any>; base: string }) {
  const v = row[f.name]
  if (f.type === 'ref') {
    if (!v) return <span className="text-faint">—</span>
    const target = resources[f.ref!]
    return <Link to={detailHref(target, v)} className="link" onClick={(e) => e.stopPropagation()}>{row[`${f.name}__label`] ?? 'View'}</Link>
  }
  if (v === null || v === undefined || v === '') {
    return f.type === 'bool' ? <Minus className="size-3.5 text-faint" /> : <span className="text-faint">—</span>
  }
  switch (f.type) {
    case 'money':
      return <span className="tabular-nums">{money(v, moneyCurrency(f, row, base))}</span>
    case 'number':
      return <span className="tabular-nums">{num(v, 8)}</span>
    case 'int':
      if (f.name === 'progress') return <Progress value={v} />
      if (f.name === 'days_to_expiry') {
        const n = Number(v)
        return <span className={cx('tabular-nums', n < 0 ? 'text-bad' : n <= 30 ? 'text-warn' : 'text-muted')}>{n < 0 ? `${-n}d ago` : `${n}d`}</span>
      }
      if (f.name.endsWith('_number')) return <span className="font-mono text-[12px] text-muted">#{v}</span>
      return <span className="tabular-nums">{num(v)}</span>
    case 'date': {
      if (DUE_FIELDS.has(f.name) && !DONE_STATUS.has(row.status) && !DONE_STATUS.has(row.effective_status)) {
        const d = daysFromToday(v) ?? 0
        return (
          <span title={relDays(v)} className={cx('tabular-nums', d < 0 ? 'text-bad' : d <= 14 ? 'text-warn' : '')}>
            {fmtDate(v)}
          </span>
        )
      }
      return <span className="tabular-nums">{fmtDate(v)}</span>
    }
    case 'datetime':
      return <span title={fmtDateTime(v)} className="tabular-nums text-muted">{timeAgo(v)}</span>
    case 'status':
      return <Badge value={String(v)} />
    case 'select':
      return <span className="text-muted">{humanize(String(v))}</span>
    case 'bool':
      return v ? <Check className="size-3.5 text-ok" /> : <Minus className="size-3.5 text-faint" />
    case 'url': {
      let host = String(v)
      try { host = new URL(String(v)).host + new URL(String(v)).pathname.replace(/\/$/, '') } catch { /* keep raw */ }
      return (
        <a href={String(v)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
          className="inline-flex max-w-[240px] items-center gap-1 truncate text-muted hover:text-accent-strong">
          <span className="truncate">{host}</span><ExternalLink className="size-3 shrink-0" />
        </a>
      )
    }
    case 'currency':
    case 'ip':
      return <span className="font-mono text-[12px]">{String(v)}</span>
    case 'textarea':
      return <span className="block max-w-[320px] truncate text-muted">{String(v)}</span>
    default:
      return <span className="block max-w-[320px] truncate">{String(v)}</span>
  }
}

export function exportValue(f: Field, row: Record<string, any>) {
  const v = row[f.name]
  if (f.type === 'ref') return row[`${f.name}__label`] ?? ''
  if (f.type === 'bool') return v ? 'Yes' : 'No'
  if (f.type === 'datetime' && v) return new Date(v).toISOString()
  return v
}
