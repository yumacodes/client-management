import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Archive, ArchiveRestore, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, Pencil, Plus, Search, Trash2, X, FileSpreadsheet,
} from 'lucide-react'
import type { Resource } from '../resources/types'
import { resources } from '../resources'
import * as crud from '../lib/crud'
import { friendlyError, type Row } from '../lib/db'
import { exportCsv, exportExcel } from '../lib/export'
import { useAsync, useDebounced, usePref, useSettings } from '../lib/hooks'
import { humanize } from '../lib/format'
import { Cell, detailHref, exportValue } from './Cell'
import { RecordForm } from './RecordForm'
import { Button, DemoTag, Empty, ErrorNote, IconButton, Spinner, cx, useConfirm, useToast } from './ui'

export function DataTable({ resource: r, fixed, compact, onChanged, presetExtra }:
  { resource: Resource; fixed?: Record<string, unknown>; compact?: boolean; onChanged?: () => void; presetExtra?: Row }) {
  const nav = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const { settings } = useSettings()
  const base = settings.base_currency

  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [sort, setSort] = useState(r.sort)
  const [page, setPage] = useState(1)
  const [archived, setArchived] = useState(false)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<Row | null | undefined>(undefined) // undefined = closed, null = new
  const [hidden, setHidden] = usePref<string[]>(`cols.${r.key}`, [])
  const [colMenu, setColMenu] = useState(false)
  const pageSize = compact ? 10 : 25

  const fixedCols = useMemo(() => Object.keys(fixed ?? {}), [fixed])
  const columns = useMemo(
    () => r.columns.filter((c) => !fixedCols.includes(c)).map((c) => crud.fieldOf(r, c)!).filter(Boolean),
    [r, fixedCols],
  )
  const visible = columns.filter((c) => !hidden.includes(c.name))
  const filterFields = r.fields.filter((f) => f.filter && !fixedCols.includes(f.name))

  const params = { search: q, filters, fixed, sort, page, pageSize, archived, dateFrom, dateTo }
  const { data, error, loading, reload } = useAsync(() => crud.list(r, params), [r.key, q, JSON.stringify(filters), JSON.stringify(fixed), sort.field, sort.dir, page, archived, dateFrom, dateTo])
  const rows = data?.rows ?? []
  const total = data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const preset = useMemo(() => ({ ...fixed, ...presetExtra }), [fixed, presetExtra])

  const refresh = () => { setSelected(new Set()); reload(); onChanged?.() }

  function toggleSort(name: string) {
    setSort((s) => (s.field === name ? { field: name, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { field: name, dir: 'asc' }))
    setPage(1)
  }

  async function del(ids: string[]) {
    const label = ids.length === 1 ? `this ${r.singular.toLowerCase()}` : `${ids.length} ${r.title.toLowerCase()}`
    const ok = await confirm({
      title: `Delete ${label}?`, danger: true, confirm: 'Delete permanently',
      body: <p>This cannot be undone. Records that depend on it are protected: the database refuses the delete if anything still references it{r.archivable ? ', and you can archive instead' : ''}.</p>,
    })
    if (!ok) return
    try { await crud.remove(r, ids); toast.ok('Deleted'); refresh() } catch (e) { toast.error(friendlyError(e)) }
  }
  async function archive(ids: string[], on: boolean) {
    try { await crud.setArchived(r, ids, on); toast.ok(on ? 'Archived' : 'Restored'); refresh() } catch (e) { toast.error(friendlyError(e)) }
  }
  async function doExport(kind: 'csv' | 'xls') {
    try {
      const all = selected.size ? rows.filter((x) => selected.has(x.id)) : (await crud.list(r, { ...params, page: 1, pageSize: 1000 })).rows
      const cols = [...columns, ...r.fields.filter((f) => !columns.includes(f) && f.type !== 'secret' && f.type !== 'textarea')]
        .map((f) => ({ key: f.name, label: f.label, format: (row: Row) => exportValue(f, row) }))
      const name = `${r.key}-${new Date().toISOString().slice(0, 10)}`
      ;(kind === 'csv' ? exportCsv : exportExcel)(name, all, cols)
    } catch (e) { toast.error(friendlyError(e)) }
  }

  const allOnPage = rows.length > 0 && rows.every((x) => selected.has(x.id))
  const activeFilters = Object.values(filters).filter(Boolean).length + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0)

  return (
    <div className={cx(!compact && 'card')}>
      {/* Toolbar */}
      <div className={cx('flex flex-wrap items-center gap-2 no-print', compact ? 'mb-3' : 'border-b border-line p-3')}>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
          <input className="input pl-8" placeholder={`Search ${r.title.toLowerCase()}…`} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
        </div>
        {filterFields.map((f) => (
          <FilterSelect key={f.name} resource={r} field={f} value={filters[f.name] ?? ''} onChange={(v) => { setFilters((x) => ({ ...x, [f.name]: v })); setPage(1) }} />
        ))}
        {r.dateField && !compact && (
          <div className="flex items-center gap-1">
            <input type="date" className="input w-[138px]" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1) }} title="From" />
            <span className="text-faint">–</span>
            <input type="date" className="input w-[138px]" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1) }} title="To" />
          </div>
        )}
        {activeFilters > 0 && (
          <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => { setFilters({}); setDateFrom(''); setDateTo(''); setPage(1) }}>Clear</Button>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {r.archivable && (
            <Button size="sm" variant={archived ? 'primary' : 'ghost'} icon={<Archive className="size-3.5" />} onClick={() => { setArchived(!archived); setPage(1) }}>
              {archived ? 'Showing archived' : 'Archived'}
            </Button>
          )}
          {!compact && (
            <div className="relative">
              <IconButton label="Columns" onClick={() => setColMenu(!colMenu)}><Columns3 className="size-4" /></IconButton>
              {colMenu && (
                <div className="absolute right-0 top-8 z-20 w-52 rounded-lg border border-line-strong bg-raised p-1.5 shadow-xl" onMouseLeave={() => setColMenu(false)}>
                  {columns.map((c) => (
                    <label key={c.name} className="flex items-center gap-2 rounded px-2 py-1 text-[12.5px] hover:bg-hover">
                      <input type="checkbox" checked={!hidden.includes(c.name)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== c.name) : [...hidden, c.name])} />
                      {c.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          <IconButton label="Export CSV" onClick={() => doExport('csv')}><Download className="size-4" /></IconButton>
          {!compact && <IconButton label="Export Excel" onClick={() => doExport('xls')}><FileSpreadsheet className="size-4" /></IconButton>}
          {!r.noCreate && (
            r.key === 'invoices'
              ? <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => nav(`/finance/invoices/new${fixed?.client_id ? `?client=${fixed.client_id}` : fixed?.project_id ? `?project=${fixed.project_id}` : ''}`)}>New invoice</Button>
              : <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEditing(null)}>New {r.singular.toLowerCase()}</Button>
          )}
        </div>
      </div>

      {/* Bulk bar */}
      {selected.size > 0 && (
        <div className="flex items-center gap-2 border-b border-line bg-accent-soft px-3 py-2 text-[12.5px] no-print">
          <span className="font-medium">{selected.size} selected</span>
          <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => doExport('csv')}>Export</Button>
          {r.archivable && <Button size="sm" variant="ghost" icon={archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />} onClick={() => archive([...selected], !archived)}>{archived ? 'Restore' : 'Archive'}</Button>}
          <Button size="sm" variant="ghost" className="text-bad" icon={<Trash2 className="size-3.5" />} onClick={() => del([...selected])}>Delete</Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>Clear selection</Button>
        </div>
      )}

      {error ? (
        <div className="p-4"><ErrorNote error={error} onRetry={reload} /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line">
                <th className="w-8 px-3"><input type="checkbox" aria-label="Select page" checked={allOnPage}
                  onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...rows.map((x) => x.id)]) : new Set([...selected].filter((id) => !rows.some((x) => x.id === id))))} /></th>
                {visible.map((c) => (
                  <th key={c.name} className="th">
                    <button className="inline-flex items-center gap-1 uppercase hover:text-fg" onClick={() => toggleSort(c.name)}>
                      {c.label}
                      {sort.field === c.name && (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                    </button>
                  </th>
                ))}
                <th className="th w-20 text-right">{loading && <Spinner className="ml-auto size-3.5" />}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const lock = r.readOnlyRow?.(row)
                return (
                  <tr key={row.id} onClick={() => nav(detailHref(r, row.id))}
                    className={cx('group cursor-pointer border-b border-line/60 transition-colors last:border-0 hover:bg-hover/60', selected.has(row.id) && 'bg-accent-soft')}>
                    <td className="px-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label="Select row" checked={selected.has(row.id)}
                        onChange={(e) => { const s = new Set(selected); e.target.checked ? s.add(row.id) : s.delete(row.id); setSelected(s) }} />
                    </td>
                    {visible.map((c, i) => (
                      <td key={c.name} className={cx('td', i === 0 && 'font-medium')}>
                        <span className="inline-flex items-center gap-1.5">
                          <Cell field={c} row={row} base={base} />
                          {i === 0 && row.is_demo && <DemoTag />}
                        </span>
                      </td>
                    ))}
                    <td className="td text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        {r.key !== 'invoices' && <IconButton label={lock ?? 'Edit'} disabled={!!lock} onClick={() => setEditing(row)}><Pencil className="size-3.5" /></IconButton>}
                        {r.archivable && <IconButton label={archived ? 'Restore' : 'Archive'} onClick={() => archive([row.id], !archived)}>{archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}</IconButton>}
                        <IconButton label={lock ?? 'Delete'} disabled={!!lock} onClick={() => del([row.id])} className="hover:text-bad"><Trash2 className="size-3.5" /></IconButton>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!loading && rows.length === 0 && (
            <Empty icon={<r.icon className="size-4" />} title={q || activeFilters ? 'No matches' : archived ? `No archived ${r.title.toLowerCase()}` : `No ${r.title.toLowerCase()} yet`}
              hint={q || activeFilters ? 'Try a different search or clear the filters.' : r.description}
              action={!r.noCreate && !q && !activeFilters && !archived && r.key !== 'invoices' ? <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEditing(null)}>Add {r.singular.toLowerCase()}</Button> : undefined} />
          )}
          {loading && rows.length === 0 && <div className="flex justify-center py-12"><Spinner /></div>}
        </div>
      )}

      {/* Pagination */}
      {total > pageSize && (
        <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12px] text-muted no-print">
          <span className="tabular-nums">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span>
          <div className="flex items-center gap-1">
            <IconButton label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></IconButton>
            <span className="tabular-nums">{page} / {pages}</span>
            <IconButton label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></IconButton>
          </div>
        </div>
      )}
      {total > 0 && total <= pageSize && !compact && <div className="border-t border-line px-3 py-2 text-[12px] text-faint">{total} {total === 1 ? r.singular.toLowerCase() : r.title.toLowerCase()}</div>}

      <RecordForm resource={r} open={editing !== undefined} record={editing ?? null} preset={preset}
        onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); refresh() }} />
    </div>
  )
}

function FilterSelect({ resource, field: f, value, onChange }: { resource: Resource; field: import('../resources/types').Field; value: string; onChange: (v: string) => void }) {
  const { data: loaded } = useAsync(async () => {
    if (f.type === 'ref') return (await crud.refOptions(f.ref!)).map((o) => ({ v: o.id, l: o.label }))
    if (!f.options) return (await crud.distinctValues(resource, f.name)).map((v) => ({ v, l: v }))
    return null
  }, [f.ref, f.name, resource.key])
  const opts = loaded ?? (f.options ?? []).map((o) => ({ v: o, l: humanize(o) }))
  return (
    <select className={cx('input w-auto max-w-[180px]', value && 'border-accent/60 text-fg')} value={value} onChange={(e) => onChange(e.target.value)} aria-label={f.label}>
      <option value="">{f.label}: all</option>
      {f.type === 'ref' && <option value="__null">{f.label}: none</option>}
      {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  )
}

export { resources }
