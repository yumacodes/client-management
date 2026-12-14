import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { useReminders, ReminderList } from '../components/ReminderList'
import { Card, Notice, PageHeader, Tabs } from '../components/ui'

const KINDS = [
  ['', 'All'], ['domain_expiry', 'Domains'], ['ssl_expiry', 'SSL'], ['hosting_renewal', 'Hosting'], ['subscription_renewal', 'Subscriptions'],
  ['invoice_overdue', 'Overdue invoices'], ['invoice_due', 'Invoices due'], ['project_deadline', 'Deadlines'], ['contract_renewal', 'Contracts'], ['task_due', 'Tasks'],
] as const

export function RemindersPage() {
  const [kind, setKind] = useState('')
  const { data } = useReminders()
  const count = (k: string) => (data ?? []).filter((r) => !k || r.kind === k).length
  return (
    <div className="animate-in">
      <PageHeader icon={<CalendarClock className="size-4" />} title="Reminders"
        description="Calculated live from your records using the lead times in Settings. Snoozing hides an item for 7 days." />
      <Tabs value={kind} onChange={setKind} tabs={KINDS.map(([k, l]) => ({ key: k, label: l, count: count(k) }))} />
      <Card pad={false}><ReminderList kind={kind || undefined} limit={500} /></Card>
      <div className="mt-4">
        <Notice>Reminders are computed by the database whenever the app is open; nothing runs while it is closed. To get emails or push alerts, schedule a job against the <code className="font-mono">upcoming_reminders</code> view (for example Neon’s pg_cron or a GitHub Actions cron).</Notice>
      </div>
    </div>
  )
}
