import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import type { Resource } from '../resources/types'
import { resources } from '../resources'
import * as crud from '../lib/crud'
import { friendlyError, q } from '../lib/db'
import { useAsync, useSettings } from '../lib/hooks'
import { fmtDateTime } from '../lib/format'
import { Cell } from '../components/Cell'
import { DataTable } from '../components/DataTable'
import { RecordForm } from '../components/RecordForm'
import { ActivityList } from '../components/ActivityList'
import { Badge, Button, Card, DemoTag, ErrorNote, Loading, PageHeader, Tabs, useConfirm, useToast } from '../components/ui'
import { DetailExtras } from './extras'

export function RecordDetail({ resource: r }: { resource: Resource }) {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const { settings } = useSettings()
  const { data: rec, error, loading, reload } = useAsync(() => crud.get(r, id), [r.key, id])
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState('overview')
  const [tick, setTick] = useState(0)

  const counts = useAsync(async () => {
    if (!r.related?.length) return {} as Record<string, number>
    const parts = r.related.map((rel, i) => {
      const t = resources[rel.resource]
      const base = Object.entries(t.base ?? {}).map(([k, v]) => ` and ${k} = '${String(v).replace(/'/g, "''")}'`).join('')
      return `(select count(*)::int from ${t.table} where ${rel.fk} = $1${base}) as c${i}`
    })
    const row = (await q(`select ${parts.join(', ')}`, [id]))[0]
    return Object.fromEntries(r.related.map((rel, i) => [rel.resource, row[`c${i}`] as number]))
  }, [r.key, id, tick])

  const groups = useMemo(() => {
    const g = new Map<string, typeof r.fields>()
    for (const f of r.fields) {
      if (f.type === 'secret' || f.name === r.label) continue
      const k = f.group ?? 'Details'
      g.set(k, [...(g.get(k) ?? []), f])
    }
    return [...g.entries()]
  }, [r])

  if (loading && !rec) return <Loading />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  if (!rec) return <ErrorNote error={`${r.singular} not found. It may have been deleted.`} />

  const lock = r.readOnlyRow?.(rec)
  const status = rec.effective_status ?? rec.status
  const changed = () => { reload(); counts.reload(); setTick((t) => t + 1) }

  async function del() {
    const ok = await confirm({
      title: `Delete ${rec!.name ?? rec!.title ?? r.singular.toLowerCase()}?`, danger: true, confirm: 'Delete permanently',
      typeToConfirm: r.key === 'clients' ? 'delete' : undefined,
      body: r.key === 'clients'
        ? <p>Deleting a client only works once it has no projects, invoices, payments, domains or other linked records. Financial and infrastructure history is never removed silently. Archiving keeps everything and hides the client from active lists.</p>
        : <p>This cannot be undone.</p>,
    })
    if (!ok) return
    try { await crud.remove(r, [id]); toast.ok('Deleted'); nav(r.path) } catch (e) { toast.error(friendlyError(e)) }
  }
  async function archive(on: boolean) {
    try { await crud.setArchived(r, [id], on); toast.ok(on ? 'Archived' : 'Restored'); reload() } catch (e) { toast.error(friendlyError(e)) }
  }

  const tabs = [
    { key: 'overview', label: 'Overview' },
    ...(r.related ?? []).map((rel) => ({ key: rel.resource, label: rel.title, count: counts.data?.[rel.resource] })),
    { key: 'activity', label: 'Activity' },
  ]
  const presetExtra = rec.client_id ? { client_id: rec.client_id } : undefined

  return (
    <div className="animate-in">
      <Link to={r.path} className="mb-3 inline-flex items-center gap-1 text-[12px] text-muted hover:text-fg no-print"><ArrowLeft className="size-3.5" />{r.title}</Link>
      <PageHeader
        icon={<r.icon className="size-4" />}
        title={<span className="inline-flex items-center gap-2">{rec[r.label] ?? r.singular}{rec.is_demo && <DemoTag />}{status && <Badge value={status} />}{rec.archived_at && <Badge value="archived" />}</span>}
        description={<>
          {rec.client_id && r.key !== 'clients' && <><Link className="link" to={`/clients/${rec.client_id}`}>{rec.client_id__label}</Link> · </>}
          Updated {fmtDateTime(rec.updated_at)}
        </>}
        actions={<>
          {!lock && <Button icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>Edit</Button>}
          {r.archivable && (rec.archived_at
            ? <Button icon={<ArchiveRestore className="size-3.5" />} onClick={() => archive(false)}>Restore</Button>
            : <Button icon={<Archive className="size-3.5" />} onClick={() => archive(true)}>Archive</Button>)}
          {!lock && <Button variant="danger" icon={<Trash2 className="size-3.5" />} onClick={del}>Delete</Button>}
        </>}
      />
      {lock && <p className="mb-4 text-[12px] text-warn">{lock}</p>}

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="space-y-4">
          <DetailExtras resource={r} record={rec} onChanged={changed} key={tick} />
          <div className="grid gap-4 lg:grid-cols-2">
            {groups.map(([g, fields]) => (
              <Card key={g} title={g}>
                <dl className="grid grid-cols-[minmax(120px,38%)_1fr] gap-x-4 gap-y-2.5 text-[13px]">
                  {fields.map((f) => (
                    <div key={f.name} className="contents">
                      <dt className="text-muted">{f.label}</dt>
                      <dd className="min-w-0 break-words">
                        {f.type === 'textarea' && rec[f.name]
                          ? <span className="whitespace-pre-wrap">{rec[f.name]}</span>
                          : <Cell field={f} row={rec} base={settings.base_currency} />}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ))}
          </div>
        </div>
      )}

      {r.related?.map((rel) => tab === rel.resource && (
        <DataTable key={rel.resource} resource={resources[rel.resource]} fixed={{ [rel.fk]: id }} compact onChanged={changed}
          presetExtra={rel.fk !== 'client_id' ? presetExtra : undefined} />
      ))}

      {tab === 'activity' && (
        <Card title="Activity history" pad={false}>
          <ActivityList entityId={id} clientId={r.key === 'clients' ? id : undefined} />
        </Card>
      )}

      <RecordForm resource={r} open={editing} record={rec} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); changed() }} />
    </div>
  )
}
