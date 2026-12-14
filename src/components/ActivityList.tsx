import { Link } from 'react-router-dom'
import { useAsync } from '../lib/hooks'
import { q } from '../lib/db'
import { fmtDateTime, humanize, timeAgo } from '../lib/format'
import { resources } from '../resources'
import { Empty, ErrorNote, Spinner, cx } from './ui'

const TABLE_TO_RESOURCE: Record<string, string> = Object.fromEntries(
  Object.values(resources).filter((r) => !r.base).map((r) => [r.table, r.key]),
)

const ACTION_TONE: Record<string, string> = {
  create: 'bg-ok', insert: 'bg-ok', update: 'bg-info', delete: 'bg-bad', archive: 'bg-warn', restore: 'bg-accent',
  login: 'bg-accent', login_failed: 'bg-bad', logout: 'bg-faint',
}

export function describe(a: Record<string, any>) {
  const what = humanize(a.entity_type?.replace(/s$/, '').replace(/_/g, ' ')) || 'Record'
  const label = a.entity_label ? `“${a.entity_label}”` : ''
  switch (a.action) {
    case 'insert': return `${what} ${label} created`
    case 'update': {
      const keys = Object.keys(a.new_values ?? {}).filter((k) => !k.endsWith('_changed'))
      if (a.new_values?.secret_enc_changed || a.new_values?.api_key_enc_changed) keys.push('secret')
      return `${what} ${label} updated${keys.length ? ` · ${keys.slice(0, 4).map(humanize).join(', ').toLowerCase()}${keys.length > 4 ? '…' : ''}` : ''}`
    }
    case 'delete': return `${what} ${label} deleted`
    case 'archive': return `${what} ${label} archived`
    case 'restore': return `${what} ${label} restored`
    case 'login': return `Signed in`
    case 'login_failed': return `Failed sign-in attempt for ${label}`
    case 'logout': return `Signed out`
    default: return `${humanize(a.action)} ${what} ${label}`
  }
}

export function ActivityList({ entityId, clientId, limit = 50, compact }: { entityId?: string; clientId?: string; limit?: number; compact?: boolean }) {
  const { data, error, loading, reload } = useAsync(() => {
    if (clientId) return q('select * from activity_logs where client_id = $1 or entity_id = $1 order by created_at desc limit $2', [clientId, limit])
    if (entityId) return q('select * from activity_logs where entity_id = $1 order by created_at desc limit $2', [entityId, limit])
    return q('select * from activity_logs order by created_at desc limit $1', [limit])
  }, [entityId, clientId, limit])

  if (error) return <div className="p-4"><ErrorNote error={error} onRetry={reload} /></div>
  if (loading && !data) return <div className="flex justify-center py-10"><Spinner /></div>
  if (!data?.length) return <Empty title="No activity yet" />
  return (
    <ol className="divide-y divide-line/60">
      {data.map((a) => {
        const rk = TABLE_TO_RESOURCE[a.entity_type]
        const canLink = rk && a.entity_id && a.action !== 'delete' && !['users'].includes(a.entity_type)
        const r = rk ? resources[rk] : undefined
        const href = r && a.entity_id ? (r.detailPath ? r.detailPath(a.entity_id) : `${r.path}/${a.entity_id}`) : ''
        return (
          <li key={a.id} className={cx('flex items-start gap-3', compact ? 'px-4 py-2' : 'px-4 py-2.5')}>
            <span className={cx('mt-1.5 size-1.5 shrink-0 rounded-full', ACTION_TONE[a.action] ?? 'bg-faint')} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px]">
                {canLink ? <Link to={href} className="hover:text-accent-strong">{describe(a)}</Link> : describe(a)}
              </div>
              <div className="text-[11.5px] text-faint">{a.actor} · <span title={fmtDateTime(a.created_at)}>{timeAgo(a.created_at)}</span></div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
