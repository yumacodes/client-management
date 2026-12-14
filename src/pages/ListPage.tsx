import type { Resource } from '../resources/types'
import { DataTable } from '../components/DataTable'
import { PageHeader } from '../components/ui'

const DESCRIPTIONS: Record<string, string> = {
  clients: 'Every client relationship, with their projects, infrastructure and money in one place.',
  projects: 'Delivery, deadlines and profitability across all client work.',
  applications: 'Every website and application you have built or manage.',
  tasks: 'Work linked to clients, projects, apps and infrastructure.',
  domains: 'Registrar, DNS and expiry for every domain. Status updates itself from the expiry date.',
  hosting: 'Where each client’s software runs, what it costs and when it bills.',
  credentials: 'Encrypted access details. Secrets are masked and every reveal is logged.',
  deployments: 'Release and version history per application.',
  transactions: 'The full income and expense ledger. Payments appear here automatically.',
  expenses: 'Operating costs: hosting, domains, software, contractors and more.',
  invoices: 'Paid, partially paid and overdue statuses are calculated from payments and due dates.',
}

export function ListPage({ resource: r }: { resource: Resource }) {
  return (
    <div className="animate-in">
      <PageHeader icon={<r.icon className="size-4" />} title={r.title} description={DESCRIPTIONS[r.key] ?? r.description} />
      <DataTable key={r.key} resource={r} />
    </div>
  )
}
