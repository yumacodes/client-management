import { useState } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { login } from '../lib/auth'
import { friendlyError } from '../lib/db'
import { Button, FormField } from '../components/ui'

function Shell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[780px] -translate-x-1/2 rounded-full bg-accent/10 blur-[120px]" />
      <div className="animate-in relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-[#5b4bd6] text-lg font-bold text-white shadow-[0_0_40px_#8b7cf644]">M</div>
          <h1 className="text-[19px] font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-[13px] text-muted">{sub}</p>
        </div>
        <div className="card p-5 shadow-2xl shadow-black/40">{children}</div>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11.5px] text-faint"><ShieldCheck className="size-3.5" />Your password also unlocks the encrypted credential vault.</p>
      </div>
    </div>
  )
}

export function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await login(username, password) } catch (e) { setErr((e as Error).message.startsWith('Incorrect') || (e as Error).message.startsWith('Too many') || (e as Error).message.startsWith('Vault') ? (e as Error).message : friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <Shell title="Sign in" sub="Private operations console">
      <form onSubmit={submit} className="space-y-3.5">
        <FormField label="Username"><input className="input" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></FormField>
        <FormField label="Password"><input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></FormField>
        {err && <p className="text-[12.5px] text-bad">{err}</p>}
        <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={!username || !password} icon={<KeyRound className="size-3.5" />}>Unlock</Button>
      </form>
    </Shell>
  )
}

export function NoAdmin() {
  return (
    <Shell title="No administrator yet" sub="Administrators are created from the command line, not in the app.">
      <ol className="list-decimal space-y-2 pl-4 text-[13px] text-muted">
        <li>In the project folder, set the password in an environment variable: <code className="font-mono text-fg">$env:ADMIN_PASSWORD = '…'</code></li>
        <li>Run <code className="font-mono text-fg">npm run admin:create -- --username admin --name "Your Name"</code></li>
        <li>Clear it: <code className="font-mono text-fg">Remove-Item Env:ADMIN_PASSWORD</code>, then reload this page.</li>
      </ol>
    </Shell>
  )
}

export function NotConfigured() {
  return (
    <Shell title="Connect your database" sub="The app needs a Neon connection string.">
      <ol className="list-decimal space-y-2 pl-4 text-[13px] text-muted">
        <li>Copy <code className="font-mono text-fg">.env.example</code> to <code className="font-mono text-fg">.env</code>.</li>
        <li>Set <code className="font-mono text-fg">VITE_DATABASE_URL</code> to your Neon connection string.</li>
        <li>Run <code className="font-mono text-fg">npm run db:migrate</code> and optionally <code className="font-mono text-fg">npm run db:seed</code>.</li>
        <li>Restart <code className="font-mono text-fg">npm run dev</code>.</li>
      </ol>
    </Shell>
  )
}
