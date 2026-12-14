import { Link } from 'react-router-dom'
import { BellOff, CalendarClock, CreditCard, FileWarning, Globe, ListTodo, Lock, Repeat, Server, Wrench, FolderKanban } from 'lucide-react'
import { q, run, friendlyError } from '../lib/db'
import { useAsync } from '../lib/hooks'
import { addDays, fmtDate, relDays } from '../lib/format'
import { resources } from '../resources'
import { detailHref } from './Cell'
import { Badge, Empty, ErrorNote, IconButton, Spinner, useToast } from './ui'

const ICONS: Record<string, typeof Globe> = {
  domain_expiry: Globe, ssl_expiry: Lock, hosting_renewal: Server, subscription_renewal: Repeat, invoice_overdue: FileWarning,
  invoice_due: CreditCard, project_deadline: FolderKanban, contract_renewal: Wrench, task_due: ListTodo,
}

export function useReminders(clientId?: string, limit = 200) {
  return useAsync(() => clientId
    ? q('select * from upcoming_reminders where client_id = $1 order by due_date limit $2', [clientId, limit])
    : q('select * from upcoming_reminders order by due_date limit $1', [limit]), [clientId, limit])
}

export function ReminderList({ clientId, limit = 50, kind }: { clientId?: string; limit?: number; kind?: string }) {
  const toast = useToast()
  const { data, error, loading, reload } = useReminders(clientId, limit)
  const rows = (data ?? []).filter((r) => !kind || r.kind === kind)

  async function snooze(key: string, days: number) {
    try {
      await run(`insert into reminder_dismissals (reminder_key, dismissed_until) values ($1, $2)
                 on conflict (reminder_key) do update set dismissed_until = excluded.dismissed_until`, [key, addDays(days)])
      toast.ok(`Snoozed for ${days} days`)
      reload()
    } catch (e) { toast.error(friendlyError(e)) }
  }

  if (error) return <div className="p-4"><ErrorNote error={error} onRetry={reload} /></div>
  if (loading && !data) return <div className="flex justify-center py-8"><Spinner /></div>
  if (!rows.length) return <Empty icon={<CalendarClock className="size-4" />} title="Nothing coming up" hint="Renewals, due invoices, deadlines and tasks appear here automatically." />
  return (
    <ul className="divide-y divide-line/60">
      {rows.map((r) => {
        const Icon = ICONS[r.kind] ?? CalendarClock
        const res = resources[r.entity_type]
        return (
          <li key={r.reminder_key} className="group flex items-center gap-3 px-4 py-2.5">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-muted"><Icon className="size-3.5" /></div>
            <div className="min-w-0 flex-1">
              <Link to={res ? detailHref(res, r.entity_id) : '#'} className="block truncate text-[13px] hover:text-accent-strong">{r.title}</Link>
              <div className="truncate text-[11.5px] text-faint">{r.detail}{r.client_name && !clientId ? ` · ${r.client_name}` : ''}</div>
            </div>
            <div className="text-right">
              <Badge value={r.urgency}>{relDays(r.due_date)}</Badge>
              <div className="mt-0.5 text-[11px] text-faint tabular-nums">{fmtDate(r.due_date)}</div>
            </div>
            <IconButton label="Snooze 7 days" className="opacity-0 group-hover:opacity-100" onClick={() => snooze(r.reminder_key, 7)}><BellOff className="size-3.5" /></IconButton>
          </li>
        )
      })}
    </ul>
  )
}
