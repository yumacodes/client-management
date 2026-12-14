import { useState } from 'react'
import { money } from '../lib/format'

export interface MonthPoint { month: string; income: number; expense: number }

const monthLabel = (m: string) => new Date(m + 'T00:00:00').toLocaleDateString(undefined, { month: 'short' })

/** Grouped monthly bars (income vs expense) with a net-profit line. */
export function MonthlyChart({ data, currency, height = 220 }: { data: MonthPoint[]; currency: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 720, H = height, padL = 52, padB = 24, padT = 12
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]))
  const minNet = Math.min(0, ...data.map((d) => d.income - d.expense))
  const top = max * 1.1, bottom = minNet * 1.1
  const y = (v: number) => padT + ((top - v) / (top - bottom)) * (H - padT - padB)
  const step = (W - padL) / Math.max(1, data.length)
  const bw = Math.min(14, step / 3.2)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => bottom + (top - bottom) * t)
  const net = data.map((d, i) => [padL + step * i + step / 2, y(d.income - d.expense)] as const)

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Monthly income and expenses">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeDasharray={Math.abs(t) < 1e-9 ? '' : '2 4'} />
            <text x={padL - 8} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--color-faint)">{money(t, currency, { compact: true })}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = padL + step * i + step / 2
          return (
            <g key={d.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={cx - step / 2} y={padT} width={step} height={H - padT - padB} fill={hover === i ? '#ffffff06' : 'transparent'} />
              <rect x={cx - bw - 1} y={y(d.income)} width={bw} height={Math.max(0, y(0) - y(d.income))} rx="2.5" fill="var(--color-accent)" />
              <rect x={cx + 1} y={y(d.expense)} width={bw} height={Math.max(0, y(0) - y(d.expense))} rx="2.5" fill="#52525b" />
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--color-faint)">{monthLabel(d.month)}</text>
            </g>
          )
        })}
        <polyline points={net.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--color-ok)" strokeWidth="1.75" strokeLinejoin="round" />
        {net.map(([x, yy], i) => <circle key={i} cx={x} cy={yy} r={hover === i ? 3.5 : 2.25} fill="var(--color-ok)" />)}
      </svg>
      {hover !== null && data[hover] && (
        <div className="pointer-events-none absolute top-1 rounded-lg border border-line-strong bg-raised px-3 py-2 text-[12px] shadow-xl"
          style={{ left: `min(calc(${((padL + step * hover + step / 2) / W) * 100}% + 12px), calc(100% - 170px))` }}>
          <div className="mb-1 font-medium">{new Date(data[hover].month + 'T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <Row c="var(--color-accent)" l="Income" v={money(data[hover].income, currency)} />
          <Row c="#52525b" l="Expenses" v={money(data[hover].expense, currency)} />
          <Row c="var(--color-ok)" l="Net" v={money(data[hover].income - data[hover].expense, currency)} />
        </div>
      )}
      <div className="mt-2 flex gap-4 text-[11.5px] text-muted">
        <Legend c="var(--color-accent)" l="Income" /><Legend c="#52525b" l="Expenses" /><Legend c="var(--color-ok)" l="Net profit" line />
      </div>
    </div>
  )
}
const Row = ({ c, l, v }: { c: string; l: string; v: string }) => (
  <div className="flex items-center justify-between gap-6"><span className="flex items-center gap-1.5 text-muted"><span className="size-2 rounded-sm" style={{ background: c }} />{l}</span><span className="tabular-nums">{v}</span></div>
)
const Legend = ({ c, l, line }: { c: string; l: string; line?: boolean }) => (
  <span className="flex items-center gap-1.5"><span className={line ? 'h-0.5 w-3 rounded' : 'size-2 rounded-sm'} style={{ background: c }} />{l}</span>
)

/** Horizontal ranked bars. */
export function BarList({ items, currency, empty = 'No data yet' }: { items: { label: string; value: number; sub?: string; href?: string }[]; currency: string; empty?: string }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)))
  if (!items.length) return <div className="py-6 text-center text-[12.5px] text-faint">{empty}</div>
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className="truncate">{i.href ? <a href={i.href} className="hover:text-accent-strong">{i.label}</a> : i.label}</span>
            <span className="shrink-0 tabular-nums text-muted">{money(i.value, currency)}{i.sub && <span className="ml-1.5 text-faint">{i.sub}</span>}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.04]">
            <div className={i.value < 0 ? 'h-full rounded-full bg-bad' : 'h-full rounded-full bg-accent/80'} style={{ width: `${(Math.abs(i.value) / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
