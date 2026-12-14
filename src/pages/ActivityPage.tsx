import { Fragment, useState } from 'react'
import { Download, ScrollText } from 'lucide-react'
import { q } from '../lib/db'
import { exportCsv } from '../lib/export'
import { useAsync, useDebounced } from '../lib/hooks'
import { fmtDateTime, humanize } from '../lib/format'
import { describe } from '../components/ActivityList'
import { Button, Card, Empty, ErrorNote, PageHeader, Spinner, Tabs, cx } from '../components/ui'

const PAGE = 50

export function ActivityPage() {
  const [tab, setTab] = useState('all')
  const [entity, setEntity] = useState('')
  const [action, setAction] = useState('')
  const [search, setSearch] = useState('')
  const s = useDebounced(search)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)

  const types = useAsync(() => q<{ entity_type: string }>('select distinct entity_type from activity_logs order by 1'), [])
  const logs = useAsync(() => tab === 'vault'
    ? q(`select id, created_at, actor, action, credential_name as entity_label, user_agent, credential_id from credential_access_logs
         where ($1::text = '' or credential_name ilike '%' || $1 || '%') order by created_at desc limit ${PAGE} offset ${page * PAGE}`, [s])
    : q(`select * from activity_logs
         where ($1::text = '' or entity_type = $1) and ($2::text = '' or action = $2)
           and ($3::text = '' or entity_label ilike '%' || $3 || '%' or actor ilike '%' || $3 || '%')
           and ($4::text <> 'auth' or action in ('login','login_failed','logout'))
         order by created_at desc limit ${PAGE} offset ${page * PAGE}`, [entity, action, s, tab]), [tab, entity, action, s, page])

  const exp = () => exportCsv(`activity-${new Date().toISOString().slice(0, 10)}`, logs.data ?? [], [
    { key: 'created_at', label: 'Time' }, { key: 'actor', label: 'Actor' }, { key: 'action', label: 'Action' },
    { key: 'entity_type', label: 'Entity' }, { key: 'entity_label', label: 'Record' },
    { key: 'changes', label: 'Changes', format: (r) => (r.new_values ? JSON.stringify(r.new_values) : '') },
  ])

  return (
    <div className="animate-in">
      <PageHeader icon={<ScrollText className="size-4" />} title="Activity log"
        description="Append-only audit trail written by database triggers. A database trigger blocks edits and deletes."
        actions={<Button icon={<Download className="size-3.5" />} onClick={exp}>Export page</Button>} />
      <Tabs value={tab} onChange={(t) => { setTab(t); setPage(0) }} tabs={[{ key: 'all', label: 'All changes' }, { key: 'auth', label: 'Sign-ins' }, { key: 'vault', label: 'Credential access' }]} />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <input className="input max-w-xs" placeholder="Search record or actor…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
          {tab === 'all' && <>
            <select className="input w-auto" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(0) }}>
              <option value="">All record types</option>
              {types.data?.map((t) => <option key={t.entity_type} value={t.entity_type}>{humanize(t.entity_type)}</option>)}
            </select>
            <select className="input w-auto" value={action} onChange={(e) => { setAction(e.target.value); setPage(0) }}>
              <option value="">All actions</option>
              {['insert', 'update', 'delete', 'archive', 'restore', 'login', 'login_failed', 'logout'].map((a) => <option key={a} value={a}>{humanize(a)}</option>)}
            </select>
          </>}
        </div>
        {logs.error ? <div className="p-4"><ErrorNote error={logs.error} onRetry={logs.reload} /></div> : (
          <table className="w-full text-[13px]">
            <thead><tr className="border-b border-line"><th className="th w-44">Time</th><th className="th w-32">Actor</th><th className="th">Event</th></tr></thead>
            <tbody>
              {logs.data?.map((l) => (
                <Fragment key={l.id}>
                  <tr onClick={() => setOpen(open === l.id ? null : l.id)} className={cx('border-b border-line/60', (l.old_values || l.new_values) && 'cursor-pointer hover:bg-hover/50')}>
                    <td className="td tabular-nums text-muted">{fmtDateTime(l.created_at)}</td>
                    <td className="td">{l.actor}</td>
                    <td className="td">{tab === 'vault' ? `${humanize(l.action)} · ${l.entity_label}` : describe(l)}</td>
                  </tr>
                  {open === l.id && (l.old_values || l.new_values) && (
                    <tr key={l.id + 'd'} className="border-b border-line/60 bg-raised/50">
                      <td colSpan={3} className="px-4 py-3"><Diff o={l.old_values} n={l.new_values} /></td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        {logs.loading && !logs.data && <div className="flex justify-center py-10"><Spinner /></div>}
        {!logs.loading && !logs.data?.length && <Empty title="No matching entries" />}
        <div className="flex items-center justify-end gap-2 border-t border-line px-3 py-2">
          <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</Button>
          <span className="text-[12px] tabular-nums text-faint">Page {page + 1}</span>
          <Button size="sm" variant="ghost" disabled={(logs.data?.length ?? 0) < PAGE} onClick={() => setPage(page + 1)}>Older</Button>
        </div>
      </Card>
    </div>
  )
}

function Diff({ o, n }: { o: Record<string, unknown> | null; n: Record<string, unknown> | null }) {
  const keys = [...new Set([...Object.keys(o ?? {}), ...Object.keys(n ?? {})])].filter((k) => !['id', 'created_at', 'updated_at'].includes(k))
  const show = (v: unknown) => (v === null || v === undefined ? '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return (
    <table className="w-full font-mono text-[11.5px]">
      <tbody>
        {keys.map((k) => (
          <tr key={k}>
            <td className="w-48 py-0.5 pr-3 text-faint">{k}</td>
            {o && <td className="py-0.5 pr-3 text-bad/80 line-through decoration-bad/40">{o[k] !== undefined ? show(o[k]) : ''}</td>}
            <td className="py-0.5 text-ok/90">{n && n[k] !== undefined ? show(n[k]) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
