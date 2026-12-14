import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { q, friendlyError } from '../lib/db'
import { useDebounced } from '../lib/hooks'
import { resources } from '../resources'
import { detailHref } from './Cell'
import { Spinner, cx } from './ui'

// Secret columns are never part of this query.
const SEARCH_SQL = `
with s as (select '%' || $1 || '%' as p)
select * from (
  (select 'clients' k, id, name as title, coalesce(contact_person, email, '') as sub from clients, s where name ilike p or business_name ilike p or email ilike p or contact_person ilike p limit 6)
  union all (select 'projects', id, name, coalesce(status, '') from projects, s where name ilike p or description ilike p limit 6)
  union all (select 'applications', id, name, coalesce(production_url, '') from applications, s where name ilike p or production_url ilike p or repo_url ilike p limit 6)
  union all (select 'domains', id, name, coalesce(expires_on::text, '') from domains, s where name ilike p limit 6)
  union all (select 'hosting', h.id, h.name, pr.name from hosting_accounts h join providers pr on pr.id = h.provider_id, s where h.name ilike p or pr.name ilike p or h.plan ilike p limit 6)
  union all (select 'credentials', id, name, coalesce(username, email, '') from service_credentials, s where name ilike p or username ilike p or login_url ilike p limit 6)
  union all (select 'invoices', id, number, client_name || ' · ' || effective_status from invoice_summary, s where number ilike p or client_name ilike p limit 6)
  union all (select 'transactions', id, description, kind || ' · ' || amount || ' ' || currency from financial_transactions, s where description ilike p or reference ilike p limit 6)
  union all (select 'tasks', id, title, status from tasks, s where title ilike p or description ilike p limit 6)
  union all (select 'documents', id, title, coalesce(file_name, '') from documents, s where title ilike p or file_name ilike p limit 6)
  union all (select 'maintenance', id, name, status from maintenance_contracts, s where name ilike p limit 4)
  union all (select 'subscriptions', id, name, status from subscriptions, s where name ilike p limit 4)
  union all (select 'providers', id, name, kind from providers, s where name ilike p limit 4)
) x`

export function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate()
  const [text, setText] = useState('')
  const term = useDebounced(text.trim(), 180)
  const [rows, setRows] = useState<{ k: string; id: string; title: string; sub: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [idx, setIdx] = useState(0)

  useEffect(() => { if (open) { setText(''); setRows([]); setIdx(0) } }, [open])
  useEffect(() => {
    if (term.length < 2) { setRows([]); return }
    let live = true
    setBusy(true)
    q(SEARCH_SQL, [term.replace(/[%_\\]/g, (c) => '\\' + c)])
      .then((r) => { if (live) { setRows(r as never); setIdx(0); setErr('') } })
      .catch((e) => live && setErr(friendlyError(e)))
      .finally(() => live && setBusy(false))
    return () => { live = false }
  }, [term])

  if (!open) return null
  const go = (r: (typeof rows)[number]) => { onClose(); nav(detailHref(resources[r.k], r.id)) }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="animate-in w-full max-w-xl overflow-hidden rounded-xl border border-line-strong bg-surface shadow-2xl shadow-black/60">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="size-4 text-faint" />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search clients, projects, domains, invoices…"
            className="h-12 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, rows.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
              if (e.key === 'Enter' && rows[idx]) go(rows[idx])
            }} />
          {busy && <Spinner />}
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-1.5">
          {err && <div className="p-3 text-[13px] text-bad">{err}</div>}
          {term.length < 2 && <div className="p-6 text-center text-[12.5px] text-faint">Type at least 2 characters. Secrets are never searched.</div>}
          {term.length >= 2 && !busy && !rows.length && !err && <div className="p-6 text-center text-[12.5px] text-faint">No results for “{term}”</div>}
          {rows.map((r, i) => {
            const res = resources[r.k]
            return (
              <button key={r.k + r.id} onMouseEnter={() => setIdx(i)} onClick={() => go(r)}
                className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left', i === idx ? 'bg-hover' : '')}>
                <res.icon className="size-4 shrink-0 text-faint" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{r.title}</span>
                  {r.sub && <span className="block truncate text-[11.5px] text-faint">{r.sub}</span>}
                </span>
                <span className="text-[11px] text-faint">{res.singular}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
