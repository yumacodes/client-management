import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, X, Inbox, Info } from 'lucide-react'
import { humanize } from '../lib/format'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ───────────── Buttons ─────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-strong shadow-[0_0_0_1px_#ffffff14_inset]',
  secondary: 'bg-raised text-fg border border-line hover:border-line-strong hover:bg-hover',
  ghost: 'text-muted hover:text-fg hover:bg-hover',
  danger: 'bg-bad/10 text-bad border border-bad/30 hover:bg-bad/20',
}
export function Button({ variant = 'secondary', size = 'md', loading, icon, children, className, disabled, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]',
        VARIANTS[variant], className,
      )}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : icon}
      {children}
    </button>
  )
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...rest} aria-label={label} title={label}
      className={cx('inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-40', className)}>
      {children}
    </button>
  )
}

// ───────────── Badges ─────────────
const TONE: Record<string, string> = {
  green: 'bg-ok/10 text-ok ring-ok/20', yellow: 'bg-warn/10 text-warn ring-warn/20', red: 'bg-bad/10 text-bad ring-bad/25',
  blue: 'bg-info/10 text-info ring-info/20', violet: 'bg-accent/10 text-accent-strong ring-accent/25', gray: 'bg-white/5 text-muted ring-white/10',
}
const STATUS_TONE: Record<string, keyof typeof TONE> = {
  active: 'green', completed: 'green', paid: 'green', production: 'green', success: 'green', income: 'green',
  in_progress: 'blue', sent: 'blue', staging: 'blue', development: 'violet', planning: 'violet', prospect: 'violet', trial: 'violet',
  under_review: 'yellow', awaiting_feedback: 'yellow', partially_paid: 'yellow', expiring_soon: 'yellow', expiring: 'yellow',
  pending: 'yellow', pending_registration: 'yellow', maintenance: 'yellow', on_hold: 'gray', paused: 'gray', soon: 'yellow',
  overdue: 'red', expired: 'red', failed: 'red', suspended: 'red', urgent: 'red', expense: 'red', rolled_back: 'red',
  high: 'yellow', medium: 'blue', low: 'gray', draft: 'gray', inactive: 'gray', archived: 'gray', cancelled: 'gray',
  transferred: 'gray', none: 'gray', stopped: 'gray', decommissioned: 'gray', refunded: 'gray', upcoming: 'blue',
}
export function Badge({ value, tone, children, dot = true }: { value?: string | null; tone?: keyof typeof TONE; children?: ReactNode; dot?: boolean }) {
  if (!value && !children) return <span className="text-faint">—</span>
  const t = tone ?? STATUS_TONE[value ?? ''] ?? 'gray'
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap', TONE[t])}>
      {dot && <span className="size-1.5 rounded-full bg-current opacity-80" />}
      {children ?? humanize(value)}
    </span>
  )
}
export const DemoTag = () => (
  <span title="Seeded demo record" className="rounded bg-accent/10 px-1 py-px text-[9.5px] font-semibold uppercase tracking-wider text-accent-strong">Demo</span>
)

// ───────────── Layout bits ─────────────
export function PageHeader({ title, description, actions, icon }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3 min-w-0">
        {icon && <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-muted">{icon}</div>}
        <div className="min-w-0">
          <h1 className="text-[20px] font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  )
}

export function Card({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <h2 className="text-[13px] font-medium text-fg">{title}</h2>
          {actions}
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

export function Stat({ label, value, sub, icon, tone }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'ok' | 'bad' | 'warn' }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between text-[12px] text-muted">
        <span>{label}</span>
        <span className="text-faint">{icon}</span>
      </div>
      <div className={cx('mt-2 text-[22px] font-semibold tracking-tight tabular-nums',
        tone === 'ok' && 'text-ok', tone === 'bad' && 'text-bad', tone === 'warn' && 'text-warn')}>{value}</div>
      {sub && <div className="mt-1 text-[12px] text-faint">{sub}</div>}
    </div>
  )
}

export function Progress({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/5">
        <div className={cx('h-full rounded-full', v === 100 ? 'bg-ok' : 'bg-accent')} style={{ width: `${v}%` }} />
      </div>
      <span className="text-[11px] tabular-nums text-muted">{v}%</span>
    </div>
  )
}

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cx('size-4 animate-spin text-muted', className)} />

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-16 text-muted"><Spinner />{label}</div>
}

export function Empty({ title = 'Nothing here yet', hint, action, icon }: { title?: string; hint?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="flex size-10 items-center justify-center rounded-full border border-line bg-raised text-faint">{icon ?? <Inbox className="size-4" />}</div>
      <div className="text-[13px] font-medium">{title}</div>
      {hint && <div className="max-w-sm text-[12px] text-muted">{hint}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ErrorNote({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-bad/30 bg-bad/5 p-3 text-[13px]">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-bad" />
      <div className="flex-1 text-fg">{error}</div>
      {onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  )
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <div className={cx('flex items-start gap-2.5 rounded-lg border p-3 text-[12.5px]',
      tone === 'warn' ? 'border-warn/30 bg-warn/5 text-fg' : 'border-line bg-raised text-muted')}>
      {tone === 'warn' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" /> : <Info className="mt-0.5 size-4 shrink-0 text-info" />}
      <div>{children}</div>
    </div>
  )
}

// ───────────── Tabs ─────────────
export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: ReactNode; count?: number }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="no-print -mx-1 mb-4 flex gap-0.5 overflow-x-auto border-b border-line px-1">
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={cx('relative whitespace-nowrap px-3 py-2 text-[13px] transition-colors',
            value === t.key ? 'text-fg' : 'text-muted hover:text-fg')}>
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 rounded bg-white/5 px-1.5 py-px text-[10.5px] tabular-nums text-faint">{t.count}</span>}
          {value === t.key && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
        </button>
      ))}
    </div>
  )
}

// ───────────── Modal ─────────────
export function Modal({ open, onClose, title, children, footer, width = 'max-w-2xl' }:
  { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('input,select,textarea,button[data-autofocus]')?.focus(), 30)
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(t) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" className={cx('animate-in w-full rounded-xl border border-line-strong bg-surface shadow-2xl shadow-black/50', width)}>
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-[14px] font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X className="size-4" /></IconButton>
        </header>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>
  )
}

// ───────────── Confirm ─────────────
interface ConfirmOpts { title: string; body?: ReactNode; confirm?: string; danger?: boolean; typeToConfirm?: string }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false)
export const useConfirm = () => useContext(ConfirmCtx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const [typed, setTyped] = useState('')
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => { setTyped(''); setState({ ...o, resolve }) }), [])
  const close = (v: boolean) => { state?.resolve(v); setState(null) }
  const blocked = !!state?.typeToConfirm && typed !== state.typeToConfirm
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title} width="max-w-md"
        footer={<>
          <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
          <Button data-autofocus variant={state?.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => close(true)}>{state?.confirm ?? 'Confirm'}</Button>
        </>}>
        <div className="space-y-3 text-[13px] text-muted">
          {state?.body}
          {state?.typeToConfirm && (
            <label className="block space-y-1.5">
              <span>Type <span className="font-mono text-fg">{state.typeToConfirm}</span> to confirm.</span>
              <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
          )}
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  )
}

// ───────────── Toasts ─────────────
interface Toast { id: number; kind: 'ok' | 'error'; text: string }
const ToastCtx = createContext<{ ok: (t: string) => void; error: (t: string) => void }>({ ok: () => {}, error: () => {} })
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x, { id, kind, text }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500)
  }, [])
  const api = useRef({ ok: (t: string) => push('ok', t), error: (t: string) => push('error', t) }).current
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className="animate-in pointer-events-auto flex items-start gap-2.5 rounded-lg border border-line-strong bg-raised px-3 py-2.5 text-[13px] shadow-xl shadow-black/40">
            {t.kind === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-bad" />}
            <span className="flex-1">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ───────────── Form field wrapper ─────────────
export function FormField({ label, hint, error, required, children, wide }: { label: string; hint?: string; error?: string; required?: boolean; children: ReactNode; wide?: boolean }) {
  return (
    <label className={cx('block space-y-1', wide && 'sm:col-span-2')}>
      <span className="text-[12px] font-medium text-muted">{label}{required && <span className="text-bad"> *</span>}</span>
      {children}
      {error ? <span className="block text-[11.5px] text-bad">{error}</span> : hint && <span className="block text-[11.5px] text-faint">{hint}</span>}
    </label>
  )
}
