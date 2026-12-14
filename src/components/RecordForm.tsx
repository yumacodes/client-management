import { useEffect, useMemo, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import type { Field, Resource } from '../resources/types'
import { CURRENCIES } from '../resources'
import * as crud from '../lib/crud'
import { friendlyError, type Row } from '../lib/db'
import { humanize, isoDate } from '../lib/format'
import { Button, FormField, Modal, Notice, useToast } from './ui'

function defaults(r: Resource, preset: Row = {}) {
  const v: Row = {}
  for (const f of crud.writable(r)) {
    const d = typeof f.default === 'function' ? (f.default as () => unknown)() : f.default
    v[f.name] = d ?? (f.type === 'bool' ? false : '')
  }
  return { ...v, ...preset }
}

function toFormValues(r: Resource, row: Row) {
  const v: Row = {}
  for (const f of crud.writable(r)) {
    const x = row[f.name]
    if (f.type === 'secret') v[f.name] = ''
    else if (f.type === 'date') v[f.name] = x ? isoDate(x) : ''
    else if (f.type === 'datetime') v[f.name] = x ? toLocalInput(x) : ''
    else if (f.type === 'bool') v[f.name] = Boolean(x)
    else v[f.name] = x ?? ''
  }
  return v
}
const toLocalInput = (x: unknown) => {
  const d = new Date(x as string)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export function RecordForm({ resource: r, open, onClose, onSaved, record, preset }:
  { resource: Resource; open: boolean; onClose: () => void; onSaved: (id: string) => void; record?: Row | null; preset?: Row }) {
  const isNew = !record
  const toast = useToast()
  const [values, setValues] = useState<Row>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setValues(record ? toFormValues(r, record) : defaults(r, preset))
    setErrors({})
    setFormError(null)
    // re-initialize only when the dialog opens or targets another record
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record?.id, r.key])

  const groups = useMemo(() => {
    const g = new Map<string, Field[]>()
    for (const f of crud.writable(r)) {
      if (f.hideInForm || (r.base && f.name in r.base)) continue
      const k = f.group ?? 'Details'
      g.set(k, [...(g.get(k) ?? []), f])
    }
    return [...g.entries()]
  }, [r])

  const set = (k: string, v: unknown) => setValues((x) => ({ ...x, [k]: v }))

  async function save() {
    const errs = crud.validate(r, values, isNew)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    setFormError(null)
    try {
      if (isNew) {
        const id = await crud.create(r, values)
        toast.ok(`${r.singular} created`)
        onSaved(id)
      } else {
        const changed = await crud.update(r, record!.id, values, record!)
        toast.ok(changed ? `${r.singular} saved` : 'No changes')
        onSaved(record!.id)
      }
    } catch (e) {
      setFormError(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isNew ? `New ${r.singular.toLowerCase()}` : `Edit ${r.singular.toLowerCase()}`}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={saving} onClick={save}>{isNew ? 'Create' : 'Save changes'}</Button>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="space-y-5" noValidate>
        {formError && <Notice tone="warn">{formError}</Notice>}
        {groups.map(([group, fields]) => (
          <fieldset key={group} className="space-y-3">
            {groups.length > 1 && <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">{group}</legend>}
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map((f) => (
                <FormField key={f.name} label={f.label} required={f.required} hint={f.type === 'secret' && !isNew ? 'Leave blank to keep the current value.' : f.hint} error={errors[f.name]} wide={f.wide}>
                  <Input f={f} value={values[f.name]} values={values} onChange={(v) => set(f.name, v)} invalid={!!errors[f.name]} isNew={isNew} hadSecret={!!record?.has_secret} />
                </FormField>
              ))}
            </div>
          </fieldset>
        ))}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

function Input({ f, value, values, onChange, invalid, isNew, hadSecret }:
  { f: Field; value: unknown; values: Row; onChange: (v: unknown) => void; invalid: boolean; isNew: boolean; hadSecret: boolean }) {
  const common = { 'aria-invalid': invalid, className: 'input' }
  const s = (value ?? '') as string
  switch (f.type) {
    case 'textarea':
      return <textarea {...common} rows={3} value={s} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
    case 'select':
    case 'status':
      return (
        <select {...common} value={s} onChange={(e) => onChange(e.target.value)}>
          {!f.required && <option value="">—</option>}
          {f.options!.map((o) => <option key={o} value={o}>{humanize(o)}</option>)}
        </select>
      )
    case 'currency':
      return (
        <select {...common} value={s} onChange={(e) => onChange(e.target.value)}>
          {!f.required && <option value="">—</option>}
          {[...new Set([...(s ? [s] : []), ...CURRENCIES])].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      )
    case 'bool':
      return (
        <span className="flex h-8 items-center">
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
        </span>
      )
    case 'ref':
      return <RefSelect f={f} value={s} values={values} onChange={onChange} invalid={invalid} />
    case 'secret':
      return <SecretInput value={s} onChange={onChange} canClear={!isNew && hadSecret} />
    case 'date':
      return <input {...common} type="date" value={s} onChange={(e) => onChange(e.target.value)} />
    case 'datetime':
      return <input {...common} type="datetime-local" value={s} onChange={(e) => onChange(e.target.value)} />
    case 'money':
    case 'number':
    case 'int':
      return <input {...common} inputMode="decimal" value={s} placeholder={f.placeholder ?? '0'} onChange={(e) => onChange(e.target.value)} />
    default:
      return <input {...common} type={f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text'} value={s} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
  }
}

function RefSelect({ f, value, values, onChange, invalid }: { f: Field; value: string; values: Row; onChange: (v: unknown) => void; invalid: boolean }) {
  const [opts, setOpts] = useState<{ id: string; label: string }[] | null>(null)
  const dep = f.refFilter ? values[f.refFilter.from] : undefined
  useEffect(() => {
    let live = true
    crud.refOptions(f.ref!, f.refFilter && dep ? { field: f.refFilter.field, value: dep } : undefined)
      .then((o) => live && setOpts(o))
      .catch(() => live && setOpts([]))
    return () => { live = false }
  }, [f.ref, f.refFilter, dep])
  return (
    <select aria-invalid={invalid} className="input" value={value} onChange={(e) => onChange(e.target.value)} disabled={!opts}>
      <option value="">{opts ? '—' : 'Loading…'}</option>
      {value && opts && !opts.some((o) => o.id === value) && <option value={value}>(current selection)</option>}
      {opts?.map((o) => <option key={o.id} value={o.id}>{o.label ?? '(unnamed)'}</option>)}
    </select>
  )
}

function SecretInput({ value, onChange, canClear }: { value: string; onChange: (v: unknown) => void; canClear: boolean }) {
  const [show, setShow] = useState(false)
  const cleared = value === '__clear__'
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <input className="input pr-9 font-mono" type={show ? 'text' : 'password'} value={cleared ? '' : value} disabled={cleared}
          autoComplete="new-password" spellCheck={false} onChange={(e) => onChange(e.target.value)} placeholder={canClear ? '••••••••' : ''} />
        <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-fg" aria-label={show ? 'Hide' : 'Show'}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {canClear && (
        <label className="flex items-center gap-1.5 text-[11.5px] text-faint">
          <input type="checkbox" checked={cleared} onChange={(e) => onChange(e.target.checked ? '__clear__' : '')} /> Remove stored value
        </label>
      )}
    </div>
  )
}
