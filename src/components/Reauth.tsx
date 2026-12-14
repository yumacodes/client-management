import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { reauthenticate } from '../lib/auth'
import { session } from '../lib/session'
import { Button, FormField, Modal } from './ui'

let pending: ((ok: boolean) => void) | null = null
let openModal: (() => void) | null = null

/** Resolves true once the user has confirmed their password recently. */
export function ensureRecentAuth(): Promise<boolean> {
  if (!session.needsReauth()) return Promise.resolve(true)
  return new Promise((resolve) => {
    pending = resolve
    openModal?.()
  })
}

export function ReauthHost() {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  openModal = () => { setPw(''); setErr(''); setOpen(true) }
  const finish = (ok: boolean) => { setOpen(false); pending?.(ok); pending = null }
  async function submit() {
    setBusy(true)
    try { await reauthenticate(pw); finish(true) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={() => finish(false)} title="Confirm it's you" width="max-w-sm"
      footer={<><Button variant="ghost" onClick={() => finish(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Confirm</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); submit() }} className="space-y-3">
        <p className="flex items-start gap-2 text-[12.5px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />Revealing or copying secrets needs your password again after 5 minutes.</p>
        <FormField label="Password" error={err}>
          <input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </FormField>
      </form>
    </Modal>
  )
}
