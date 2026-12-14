import {
  Users, FolderKanban, AppWindow, ListTodo, Globe, Server, KeyRound, Rocket, ArrowLeftRight, FileText,
  CreditCard, Receipt, Wrench, Repeat, Files, Building2, Network, Contact, MessagesSquare, Flag, History,
  ClipboardList, Coins,
} from 'lucide-react'
import type { Field, Resource } from './types'
import { addDays, today } from '../lib/format'

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NGN', 'KES', 'ZAR', 'GHS', 'INR', 'AED', 'JPY', 'CHF', 'SEK', 'BRL', 'MXN'] as const

const PRIORITY = ['low', 'medium', 'high', 'urgent'] as const
const ENV = ['development', 'staging', 'production'] as const
const INCOME_CATS = ['project_payment', 'development_fee', 'maintenance', 'hosting_management', 'domain_management', 'other_service'] as const
const EXPENSE_CATS = ['hosting', 'domain_registration', 'domain_renewal', 'software', 'infrastructure', 'api', 'contractor', 'marketing', 'office', 'tax', 'other_expense'] as const
const METHODS = ['bank_transfer', 'card', 'paypal', 'stripe', 'cash', 'mobile_money', 'crypto', 'cheque', 'other'] as const

const f = {
  client: (o: Partial<Field> = {}): Field => ({ name: 'client_id', label: 'Client', type: 'ref', ref: 'clients', filter: true, ...o }),
  project: (o: Partial<Field> = {}): Field => ({ name: 'project_id', label: 'Project', type: 'ref', ref: 'projects', refFilter: { field: 'client_id', from: 'client_id' }, ...o }),
  app: (o: Partial<Field> = {}): Field => ({ name: 'application_id', label: 'Application', type: 'ref', ref: 'applications', refFilter: { field: 'client_id', from: 'client_id' }, ...o }),
  provider: (o: Partial<Field> = {}): Field => ({ name: 'provider_id', label: 'Provider', type: 'ref', ref: 'providers', filter: true, ...o }),
  currency: (o: Partial<Field> = {}): Field => ({ name: 'currency', label: 'Currency', type: 'currency', required: true, default: 'USD', ...o }),
  notes: (o: Partial<Field> = {}): Field => ({ name: 'notes', label: 'Notes', type: 'textarea', wide: true, group: 'Notes', ...o }),
  status: (options: readonly string[], def: string, o: Partial<Field> = {}): Field => ({ name: 'status', label: 'Status', type: 'status', options, default: def, required: true, filter: true, ...o }),
}

export const resources: Record<string, Resource> = {}
const def = (r: Resource) => (resources[r.key] = r)

// ───────────── Business ─────────────
def({
  key: 'clients', table: 'clients', title: 'Clients', singular: 'Client', icon: Users, path: '/clients', label: 'name',
  archivable: true, sort: { field: 'name', dir: 'asc' },
  search: ['name', 'business_name', 'contact_person', 'email', 'industry', 'country'],
  columns: ['client_number', 'name', 'contact_person', 'email', 'category', 'country', 'status', 'onboarded_on'],
  fields: [
    { name: 'client_number', label: 'Client ID', type: 'int', computed: true },
    { name: 'name', label: 'Client / company name', type: 'text', required: true, group: 'Identity' },
    { name: 'business_name', label: 'Registered business name', type: 'text', group: 'Identity' },
    { name: 'category', label: 'Category', type: 'select', options: ['individual', 'small_business', 'corporate', 'organization', 'startup'], default: 'small_business', required: true, filter: true, group: 'Identity' },
    { name: 'industry', label: 'Industry', type: 'text', group: 'Identity' },
    f.status(['active', 'inactive', 'prospect', 'archived'], 'active', { group: 'Identity' }),
    { name: 'onboarded_on', label: 'Date onboarded', type: 'date', default: today, group: 'Identity' },
    { name: 'contact_person', label: 'Contact person', type: 'text', group: 'Contact' },
    { name: 'email', label: 'Email', type: 'email', group: 'Contact' },
    { name: 'phone', label: 'Phone', type: 'text', group: 'Contact' },
    { name: 'alt_phone', label: 'Alternative phone', type: 'text', group: 'Contact' },
    { name: 'communication_pref', label: 'Preferred channel', type: 'select', options: ['email', 'phone', 'whatsapp', 'slack', 'in_person', 'other'], group: 'Contact' },
    { name: 'website', label: 'Company website', type: 'url', group: 'Contact' },
    { name: 'address', label: 'Business address', type: 'textarea', wide: true, group: 'Location' },
    { name: 'country', label: 'Country', type: 'text', filter: true, group: 'Location' },
    f.notes({ label: 'General notes' }),
    { name: 'internal_remarks', label: 'Internal remarks', type: 'textarea', wide: true, group: 'Notes', hint: 'Never shown on client-facing documents.' },
  ],
  related: [
    { resource: 'projects', fk: 'client_id', title: 'Projects' },
    { resource: 'applications', fk: 'client_id', title: 'Websites & apps' },
    { resource: 'domains', fk: 'client_id', title: 'Domains' },
    { resource: 'hosting', fk: 'client_id', title: 'Hosting' },
    { resource: 'credentials', fk: 'client_id', title: 'Credentials' },
    { resource: 'invoices', fk: 'client_id', title: 'Invoices' },
    { resource: 'payments', fk: 'client_id', title: 'Payments' },
    { resource: 'maintenance', fk: 'client_id', title: 'Maintenance' },
    { resource: 'expenses', fk: 'client_id', title: 'Expenses' },
    { resource: 'documents', fk: 'client_id', title: 'Documents' },
    { resource: 'contacts', fk: 'client_id', title: 'Contacts' },
    { resource: 'communications', fk: 'client_id', title: 'Communication' },
    { resource: 'tasks', fk: 'client_id', title: 'Tasks' },
  ],
})

def({
  key: 'contacts', table: 'client_contacts', title: 'Contacts', singular: 'Contact', icon: Contact, path: '/contacts', label: 'name',
  sort: { field: 'name', dir: 'asc' }, search: ['name', 'email', 'role'], columns: ['name', 'client_id', 'role', 'email', 'phone', 'is_primary'],
  fields: [
    f.client({ required: true }), { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'role', label: 'Role', type: 'text' },
    { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone', type: 'text' },
    { name: 'is_primary', label: 'Primary contact', type: 'bool', default: false }, f.notes(),
  ],
})

def({
  key: 'communications', table: 'client_communications', title: 'Communication history', singular: 'Communication', icon: MessagesSquare,
  path: '/communications', label: 'subject', sort: { field: 'occurred_at', dir: 'desc' }, search: ['subject', 'summary'],
  columns: ['occurred_at', 'client_id', 'channel', 'direction', 'subject'],
  fields: [
    f.client({ required: true }), { name: 'subject', label: 'Subject', type: 'text', required: true, wide: true },
    { name: 'channel', label: 'Channel', type: 'select', options: ['email', 'phone', 'meeting', 'whatsapp', 'slack', 'other'], default: 'email', required: true, filter: true },
    { name: 'direction', label: 'Direction', type: 'select', options: ['inbound', 'outbound'], default: 'outbound', required: true },
    { name: 'occurred_at', label: 'When', type: 'datetime', required: true, default: () => new Date().toISOString().slice(0, 16) },
    { name: 'summary', label: 'Summary', type: 'textarea', wide: true },
  ],
})

def({
  key: 'projects', table: 'projects', title: 'Projects', singular: 'Project', icon: FolderKanban, path: '/projects', label: 'name',
  archivable: true, sort: { field: 'due_date', dir: 'asc' }, dateField: 'start_date',
  joins: 'left join project_financials pf on pf.project_id = t.id',
  search: ['name', 'description', 'assignee'],
  columns: ['project_number', 'name', 'client_id', 'category', 'status', 'priority', 'progress', 'due_date', 'price', 'received_base'],
  fields: [
    { name: 'project_number', label: 'Project ID', type: 'int', computed: true },
    { name: 'name', label: 'Project name', type: 'text', required: true, group: 'Overview', wide: true },
    f.client({ required: true, group: 'Overview' }),
    { name: 'category', label: 'Category', type: 'select', options: ['business_website', 'ecommerce', 'web_app', 'saas', 'management_system', 'api', 'database', 'maintenance', 'other'], default: 'business_website', required: true, filter: true, group: 'Overview' },
    f.status(['planning', 'in_progress', 'under_review', 'awaiting_feedback', 'on_hold', 'completed', 'cancelled'], 'planning', { group: 'Overview' }),
    { name: 'priority', label: 'Priority', type: 'status', options: PRIORITY, default: 'medium', required: true, filter: true, group: 'Overview' },
    { name: 'progress', label: 'Progress %', type: 'int', min: 0, max: 100, default: 0, group: 'Overview' },
    { name: 'assignee', label: 'Assigned to', type: 'text', group: 'Overview' },
    { name: 'description', label: 'Description', type: 'textarea', wide: true, group: 'Overview' },
    { name: 'start_date', label: 'Start date', type: 'date', default: today, group: 'Schedule' },
    { name: 'due_date', label: 'Expected delivery', type: 'date', group: 'Schedule' },
    { name: 'completed_on', label: 'Actual completion', type: 'date', group: 'Schedule' },
    { name: 'price', label: 'Agreed price', type: 'money', required: true, default: 0, min: 0, group: 'Financials' },
    f.currency({ group: 'Financials' }),
    { name: 'estimated_cost', label: 'Estimated dev cost', type: 'money', default: 0, min: 0, group: 'Financials' },
    { name: 'received_base', label: 'Received (base)', type: 'money', computed: true, expr: 'pf.received_base', currencyField: '__base' },
    { name: 'actual_cost_base', label: 'Actual cost (base)', type: 'money', computed: true, expr: 'pf.actual_cost_base', currencyField: '__base' },
    { name: 'deliverables', label: 'Deliverables', type: 'textarea', wide: true, group: 'Notes' },
    f.notes(),
  ],
  related: [
    { resource: 'milestones', fk: 'project_id', title: 'Milestones' },
    { resource: 'tasks', fk: 'project_id', title: 'Tasks' },
    { resource: 'applications', fk: 'project_id', title: 'Applications' },
    { resource: 'invoices', fk: 'project_id', title: 'Invoices' },
    { resource: 'payments', fk: 'project_id', title: 'Payments' },
    { resource: 'expenses', fk: 'project_id', title: 'Costs' },
    { resource: 'documents', fk: 'project_id', title: 'Documents' },
  ],
})

def({
  key: 'milestones', table: 'project_milestones', title: 'Milestones', singular: 'Milestone', icon: Flag, path: '/milestones', label: 'title',
  sort: { field: 'sort_order', dir: 'asc' }, search: ['title'], columns: ['sort_order', 'title', 'project_id', 'status', 'due_date', 'completed_on', 'amount'],
  fields: [
    { name: 'project_id', label: 'Project', type: 'ref', ref: 'projects', required: true },
    { name: 'title', label: 'Title', type: 'text', required: true },
    f.status(['pending', 'in_progress', 'completed'], 'pending'),
    { name: 'due_date', label: 'Due', type: 'date' }, { name: 'completed_on', label: 'Completed', type: 'date' },
    { name: 'amount', label: 'Billing amount', type: 'money', min: 0, currencyField: '__none' },
    { name: 'sort_order', label: 'Order', type: 'int', default: 0 },
    { name: 'description', label: 'Description', type: 'textarea', wide: true },
  ],
})

def({
  key: 'applications', table: 'applications', title: 'Applications', singular: 'Application', icon: AppWindow, path: '/applications',
  label: 'name', archivable: true, sort: { field: 'name', dir: 'asc' },
  search: ['name', 'production_url', 'tech_stack', 'deployment_platform', 'repo_url'],
  columns: ['name', 'client_id', 'app_type', 'production_url', 'deployment_platform', 'current_version', 'status', 'last_deployed_on'],
  fields: [
    { name: 'name', label: 'Application name', type: 'text', required: true, group: 'Overview' },
    f.client({ required: true, group: 'Overview' }), f.project({ group: 'Overview' }),
    { name: 'app_type', label: 'Type', type: 'select', options: ['website', 'web_app', 'ecommerce', 'saas', 'api', 'dashboard', 'mobile_backend', 'cms', 'other'], default: 'website', required: true, filter: true, group: 'Overview' },
    f.status(['development', 'staging', 'production', 'maintenance', 'suspended', 'archived'], 'development', { group: 'Overview' }),
    { name: 'current_version', label: 'Current version', type: 'text', group: 'Overview' },
    { name: 'description', label: 'Description', type: 'textarea', wide: true, group: 'Overview' },
    { name: 'production_url', label: 'Production URL', type: 'url', group: 'URLs' },
    { name: 'staging_url', label: 'Staging URL', type: 'url', group: 'URLs' },
    { name: 'frontend_tech', label: 'Frontend', type: 'text', group: 'Technology' },
    { name: 'backend_tech', label: 'Backend', type: 'text', group: 'Technology' },
    { name: 'database_tech', label: 'Database', type: 'text', group: 'Technology' },
    { name: 'tech_stack', label: 'Full stack', type: 'text', group: 'Technology', placeholder: 'React, Node.js, Postgres…' },
    { name: 'repo_url', label: 'Repository URL', type: 'url', group: 'Source & deployment' },
    { name: 'git_provider', label: 'Git host', type: 'select', options: ['github', 'gitlab', 'bitbucket', 'azure_devops', 'other'], group: 'Source & deployment' },
    { name: 'repo_branch', label: 'Branch', type: 'text', default: 'main', group: 'Source & deployment' },
    { name: 'deployment_platform', label: 'Deployment platform', type: 'text', filter: true, group: 'Source & deployment' },
    { name: 'first_deployed_on', label: 'First deployed', type: 'date', group: 'Source & deployment' },
    { name: 'last_deployed_on', label: 'Last deployed', type: 'date', group: 'Source & deployment' },
    { name: 'environment_notes', label: 'Environment notes', type: 'textarea', wide: true, group: 'Notes', hint: 'Env var names, build commands. Put secret values in the vault.' },
    f.notes({ label: 'Development notes' }),
  ],
  related: [
    { resource: 'domains', fk: 'application_id', title: 'Domains' },
    { resource: 'infrastructure', fk: 'application_id', title: 'Infrastructure' },
    { resource: 'deployments', fk: 'application_id', title: 'Deployments & versions' },
    { resource: 'credentials', fk: 'application_id', title: 'Credentials' },
    { resource: 'maintenance', fk: 'application_id', title: 'Maintenance' },
    { resource: 'tasks', fk: 'application_id', title: 'Tasks' },
    { resource: 'documents', fk: 'application_id', title: 'Documents' },
  ],
})

def({
  key: 'tasks', table: 'tasks', title: 'Tasks', singular: 'Task', icon: ListTodo, path: '/tasks', label: 'title',
  sort: { field: 'due_date', dir: 'asc' }, search: ['title', 'description', 'assignee'],
  columns: ['title', 'client_id', 'project_id', 'category', 'priority', 'status', 'due_date', 'assignee'],
  fields: [
    { name: 'title', label: 'Task', type: 'text', required: true, wide: true },
    f.status(['pending', 'in_progress', 'completed', 'cancelled'], 'pending'),
    { name: 'priority', label: 'Priority', type: 'status', options: PRIORITY, default: 'medium', required: true, filter: true },
    { name: 'category', label: 'Category', type: 'select', options: ['development', 'design', 'maintenance', 'infrastructure', 'billing', 'admin', 'client', 'other'], default: 'development', required: true, filter: true },
    { name: 'due_date', label: 'Due date', type: 'date' },
    { name: 'assignee', label: 'Assigned to', type: 'text' },
    f.client({ group: 'Links' }), f.project({ group: 'Links' }), f.app({ group: 'Links' }),
    { name: 'hosting_account_id', label: 'Hosting account', type: 'ref', ref: 'hosting', group: 'Links' },
    { name: 'contract_id', label: 'Maintenance contract', type: 'ref', ref: 'maintenance', refFilter: { field: 'client_id', from: 'client_id' }, group: 'Links' },
    { name: 'completed_at', label: 'Completed at', type: 'datetime', group: 'Links' },
    { name: 'description', label: 'Description', type: 'textarea', wide: true, group: 'Details' },
  ],
})

// ───────────── Infrastructure ─────────────
def({
  key: 'domains', table: 'domains', source: 'domain_overview', title: 'Domains', singular: 'Domain', icon: Globe, path: '/domains', label: 'name',
  sort: { field: 'expires_on', dir: 'asc' }, search: ['name', 'registrar_account', 'nameservers'],
  columns: ['name', 'client_id', 'registrar_id', 'dns_provider_id', 'expires_on', 'days_to_expiry', 'renewal_cost', 'auto_renew', 'effective_status', 'ssl_status'],
  fields: [
    { name: 'name', label: 'Domain name', type: 'text', required: true, placeholder: 'example.com', hint: 'Lowercase, no protocol.' },
    f.client({ required: true }), f.app(),
    f.status(['active', 'pending_registration', 'transferred', 'cancelled'], 'active', { label: 'Record status', filter: false }),
    { name: 'effective_status', label: 'Status', type: 'status', computed: true, filter: true, options: ['active', 'expiring_soon', 'expired', 'pending_registration', 'transferred', 'cancelled'] },
    { name: 'days_to_expiry', label: 'Days left', type: 'int', computed: true },
    { name: 'registrar_id', label: 'Registrar', type: 'ref', ref: 'providers', filter: true, group: 'Registrar' },
    { name: 'registrar_account', label: 'Registrar account', type: 'text', group: 'Registrar' },
    { name: 'registered_on', label: 'Registered', type: 'date', group: 'Registrar' },
    { name: 'expires_on', label: 'Expires', type: 'date', group: 'Registrar' },
    { name: 'auto_renew', label: 'Auto-renew', type: 'bool', default: false, group: 'Registrar' },
    { name: 'registration_cost', label: 'Registration cost', type: 'money', min: 0, group: 'Costs' },
    { name: 'renewal_cost', label: 'Renewal cost', type: 'money', min: 0, group: 'Costs' },
    f.currency({ group: 'Costs' }),
    { name: 'dns_provider_id', label: 'DNS provider', type: 'ref', ref: 'providers', group: 'DNS & SSL' },
    { name: 'nameservers', label: 'Nameservers', type: 'text', wide: true, group: 'DNS & SSL' },
    { name: 'ssl_status', label: 'SSL', type: 'status', options: ['active', 'expiring', 'expired', 'none', 'pending'], default: 'active', required: true, group: 'DNS & SSL' },
    { name: 'ssl_expires_on', label: 'SSL expires', type: 'date', group: 'DNS & SSL' },
    { name: 'dns_notes', label: 'DNS configuration', type: 'textarea', wide: true, group: 'DNS & SSL' },
    f.notes(),
  ],
  related: [
    { resource: 'domain_events', fk: 'domain_id', title: 'Renewals & transfers' },
    { resource: 'credentials', fk: 'domain_id', title: 'Credentials' },
  ],
})

def({
  key: 'domain_events', table: 'domain_events', title: 'Domain history', singular: 'Domain event', icon: History, path: '/domain-events',
  label: 'event_type', sort: { field: 'event_date', dir: 'desc' }, search: ['notes', 'from_registrar', 'to_registrar'],
  columns: ['event_date', 'domain_id', 'event_type', 'amount', 'from_registrar', 'to_registrar'],
  fields: [
    { name: 'domain_id', label: 'Domain', type: 'ref', ref: 'domains', required: true },
    { name: 'event_type', label: 'Event', type: 'select', options: ['registered', 'renewed', 'transferred_in', 'transferred_out', 'dns_change', 'ssl_renewed', 'other'], required: true, default: 'renewed', filter: true },
    { name: 'event_date', label: 'Date', type: 'date', required: true, default: today },
    { name: 'amount', label: 'Amount', type: 'money', min: 0 }, f.currency({ required: false }),
    { name: 'from_registrar', label: 'From registrar', type: 'text' }, { name: 'to_registrar', label: 'To registrar', type: 'text' },
    f.notes(),
  ],
})

def({
  key: 'providers', table: 'providers', title: 'Providers', singular: 'Provider', icon: Building2, path: '/providers', label: 'name',
  sort: { field: 'name', dir: 'asc' }, search: ['name', 'website'], columns: ['name', 'kind', 'website', 'dashboard_url'],
  description: 'Registrars, hosts, DNS, clouds and SaaS vendors. Each record links to them independently.',
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'kind', label: 'Kind', type: 'select', options: ['hosting', 'registrar', 'dns', 'cloud', 'database', 'storage', 'email', 'git', 'saas', 'payments', 'other'], default: 'other', required: true, filter: true },
    { name: 'website', label: 'Website', type: 'url' }, { name: 'dashboard_url', label: 'Dashboard URL', type: 'url' }, f.notes(),
  ],
  related: [
    { resource: 'hosting', fk: 'provider_id', title: 'Hosting accounts' },
    { resource: 'infrastructure', fk: 'provider_id', title: 'Infrastructure' },
    { resource: 'credentials', fk: 'provider_id', title: 'Credentials' },
    { resource: 'subscriptions', fk: 'provider_id', title: 'Subscriptions' },
  ],
})

def({
  key: 'hosting', table: 'hosting_accounts', title: 'Hosting', singular: 'Hosting account', icon: Server, path: '/hosting', label: 'name',
  sort: { field: 'next_billing_on', dir: 'asc' }, search: ['name', 'plan', 'account_login', 'notes'],
  columns: ['name', 'provider_id', 'client_id', 'hosting_type', 'plan', 'monthly_cost', 'billing_cycle', 'next_billing_on', 'status'],
  fields: [
    { name: 'name', label: 'Account name', type: 'text', required: true },
    f.provider({ required: true }), f.client({ hint: 'Leave empty for agency-owned accounts shared across clients.' }),
    { name: 'hosting_type', label: 'Type', type: 'select', options: ['paas', 'vps', 'dedicated', 'shared', 'serverless', 'static', 'container', 'other'], default: 'paas', required: true, filter: true },
    { name: 'plan', label: 'Plan', type: 'text' },
    f.status(['active', 'suspended', 'cancelled', 'trial'], 'active'),
    { name: 'account_login', label: 'Account email / username', type: 'text', group: 'Access', hint: 'Passwords belong in Credentials.' },
    { name: 'dashboard_url', label: 'Dashboard URL', type: 'url', group: 'Access' },
    { name: 'monthly_cost', label: 'Cost per cycle', type: 'money', required: true, default: 0, min: 0, group: 'Billing' },
    f.currency({ group: 'Billing' }),
    { name: 'billing_cycle', label: 'Billing cycle', type: 'select', options: ['monthly', 'quarterly', 'annual', 'usage', 'free'], default: 'monthly', required: true, group: 'Billing' },
    { name: 'next_billing_on', label: 'Next billing date', type: 'date', group: 'Billing' },
    { name: 'billed_to', label: 'Billed to', type: 'select', options: ['agency', 'client'], default: 'agency', required: true, group: 'Billing' },
    f.notes({ label: 'Infrastructure notes' }),
  ],
  related: [
    { resource: 'infrastructure', fk: 'hosting_account_id', title: 'Resources' },
    { resource: 'credentials', fk: 'hosting_account_id', title: 'Credentials' },
    { resource: 'tasks', fk: 'hosting_account_id', title: 'Tasks' },
    { resource: 'documents', fk: 'hosting_account_id', title: 'Documents' },
  ],
})

def({
  key: 'infrastructure', table: 'infrastructure_resources', title: 'Infrastructure', singular: 'Resource', icon: Network, path: '/infrastructure',
  label: 'name', sort: { field: 'name', dir: 'asc' }, search: ['name', 'region', 'resources', 'notes'],
  description: 'Each row is one role an application relies on: hosting, DNS, database, storage, email…',
  columns: ['name', 'application_id', 'provider_id', 'role', 'environment', 'ip_address', 'region', 'monthly_cost', 'status'],
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'application_id', label: 'Application', type: 'ref', ref: 'applications', filter: true },
    f.provider({ required: true }),
    { name: 'hosting_account_id', label: 'Hosting account', type: 'ref', ref: 'hosting' },
    { name: 'role', label: 'Role', type: 'select', options: ['hosting', 'dns', 'database', 'storage', 'cdn', 'email', 'deployment', 'monitoring', 'server', 'other'], default: 'hosting', required: true, filter: true },
    { name: 'environment', label: 'Environment', type: 'select', options: ENV, default: 'production', required: true, filter: true },
    f.status(['active', 'stopped', 'decommissioned'], 'active'),
    { name: 'ip_address', label: 'IP address', type: 'ip', group: 'Server' },
    { name: 'region', label: 'Region', type: 'text', group: 'Server' },
    { name: 'operating_system', label: 'Operating system', type: 'text', group: 'Server' },
    { name: 'resources', label: 'Resource allocation', type: 'text', group: 'Server', placeholder: '2 vCPU / 4 GB / 80 GB' },
    { name: 'monthly_cost', label: 'Monthly cost', type: 'money', default: 0, min: 0, group: 'Cost' }, f.currency({ group: 'Cost' }),
    f.notes(),
  ],
})

def({
  key: 'credentials', table: 'service_credentials', title: 'Credentials', singular: 'Credential', icon: KeyRound, path: '/credentials',
  label: 'name', sort: { field: 'name', dir: 'asc' }, search: ['name', 'username', 'email', 'login_url', 'account_identifier'],
  columns: ['name', 'category', 'provider_id', 'client_id', 'application_id', 'username', 'has_secret', 'updated_at'],
  fields: [
    { name: 'name', label: 'Credential name', type: 'text', required: true, group: 'Service' },
    { name: 'category', label: 'Category', type: 'select', options: ['registrar', 'hosting', 'cloud', 'dns', 'database', 'cms_admin', 'website_admin', 'git', 'email', 'api', 'server', 'payments', 'other'], default: 'hosting', required: true, filter: true, group: 'Service' },
    f.provider({ group: 'Service' }), f.client({ group: 'Service' }), f.app({ group: 'Service' }),
    { name: 'hosting_account_id', label: 'Hosting account', type: 'ref', ref: 'hosting', group: 'Service' },
    { name: 'domain_id', label: 'Domain', type: 'ref', ref: 'domains', group: 'Service' },
    { name: 'login_url', label: 'Login URL', type: 'url', group: 'Login' },
    { name: 'username', label: 'Username', type: 'text', group: 'Login' },
    { name: 'email', label: 'Email', type: 'email', group: 'Login' },
    { name: 'account_identifier', label: 'Account ID', type: 'text', group: 'Login' },
    { name: 'secret_enc', label: 'Password / secret', type: 'secret', group: 'Secrets', hint: 'Encrypted in your browser before it is saved.' },
    { name: 'api_key_enc', label: 'API key', type: 'secret', group: 'Secrets' },
    { name: 'has_secret', label: 'Secret', type: 'bool', computed: true, expr: '(t.secret_enc is not null or t.api_key_enc is not null)' },
    { name: 'secret_updated_at', label: 'Secret changed', type: 'datetime', computed: true },
    f.notes({ hint: 'Not encrypted. Do not paste secrets here.' }),
  ],
})

def({
  key: 'deployments', table: 'deployments', title: 'Deployments', singular: 'Deployment', icon: Rocket, path: '/deployments', label: 'version',
  sort: { field: 'deployed_at', dir: 'desc' }, search: ['version', 'commit_ref', 'platform', 'notes'],
  columns: ['deployed_at', 'application_id', 'version', 'environment', 'platform', 'commit_ref', 'status'],
  fields: [
    { name: 'application_id', label: 'Application', type: 'ref', ref: 'applications', required: true, filter: true },
    { name: 'version', label: 'Version', type: 'text' },
    { name: 'environment', label: 'Environment', type: 'select', options: ENV, default: 'production', required: true, filter: true },
    { name: 'platform', label: 'Platform', type: 'text' },
    { name: 'commit_ref', label: 'Commit / tag', type: 'text' },
    { name: 'deployed_at', label: 'Deployed at', type: 'datetime', required: true, default: () => new Date().toISOString().slice(0, 16) },
    f.status(['success', 'failed', 'rolled_back', 'in_progress'], 'success'), f.notes(),
  ],
})

// ───────────── Finance ─────────────
const txFields = (kind: 'income' | 'expense' | null): Field[] => [
  ...(kind ? [] : [{ name: 'kind', label: 'Type', type: 'select', options: ['income', 'expense'], required: true, default: 'expense', filter: true } as Field]),
  { name: 'description', label: 'Description', type: 'text', required: true, wide: true },
  { name: 'category', label: 'Category', type: 'select', options: kind === 'income' ? INCOME_CATS : kind === 'expense' ? EXPENSE_CATS : [...INCOME_CATS, ...EXPENSE_CATS], required: true, default: kind === 'income' ? 'other_service' : 'other_expense', filter: true },
  { name: 'amount', label: 'Amount', type: 'money', required: true, min: 0.01 }, f.currency(),
  { name: 'occurred_on', label: 'Date', type: 'date', required: true, default: today },
  f.status(['pending', 'completed', 'failed', 'refunded'], 'completed'),
  { name: 'method', label: 'Payment method', type: 'select', options: METHODS },
  { name: 'reference', label: 'Reference', type: 'text' },
  f.client({ group: 'Links' }), f.project({ group: 'Links' }),
  { name: 'subscription_id', label: 'Subscription', type: 'ref', ref: 'subscriptions', group: 'Links' },
  { name: 'hosting_account_id', label: 'Hosting account', type: 'ref', ref: 'hosting', group: 'Links' },
  { name: 'domain_id', label: 'Domain', type: 'ref', ref: 'domains', group: 'Links' },
  { name: 'amount_base', label: 'Base amount', type: 'money', computed: true, expr: 'to_base(t.amount, t.currency, t.occurred_on)', currencyField: '__base' },
  { name: 'payment_id', label: 'Payment', type: 'text', computed: true, hideInForm: true },
  f.notes(),
]
const ledgerLock = (r: Record<string, any>) => (r.payment_id ? 'Mirrors a payment. Edit the payment instead.' : null)

def({
  key: 'transactions', table: 'financial_transactions', title: 'Transactions', singular: 'Transaction', icon: ArrowLeftRight, path: '/finance/transactions',
  label: 'description', sort: { field: 'occurred_on', dir: 'desc' }, dateField: 'occurred_on', search: ['description', 'reference', 'notes'],
  columns: ['occurred_on', 'kind', 'description', 'category', 'client_id', 'amount', 'amount_base', 'status'],
  fields: txFields(null), readOnlyRow: ledgerLock,
})
def({
  key: 'expenses', table: 'financial_transactions', title: 'Expenses', singular: 'Expense', icon: Receipt, path: '/finance/expenses',
  label: 'description', base: { kind: 'expense' }, sort: { field: 'occurred_on', dir: 'desc' }, dateField: 'occurred_on',
  search: ['description', 'reference', 'notes'], columns: ['occurred_on', 'description', 'category', 'client_id', 'project_id', 'amount', 'amount_base', 'status'],
  fields: txFields('expense'), readOnlyRow: ledgerLock,
})
def({
  key: 'payments', table: 'payments', title: 'Payments', singular: 'Payment', icon: CreditCard, path: '/finance/payments', label: 'reference',
  sort: { field: 'paid_on', dir: 'desc' }, dateField: 'paid_on', search: ['reference', 'notes'],
  description: 'Payments received. Each payment is mirrored into the transaction ledger automatically.',
  columns: ['paid_on', 'client_id', 'invoice_id', 'project_id', 'amount', 'method', 'category', 'reference'],
  fields: [
    f.client({ required: true, hint: 'Filled from the invoice when one is selected.' }),
    { name: 'invoice_id', label: 'Invoice', type: 'ref', ref: 'invoices', refFilter: { field: 'client_id', from: 'client_id' } },
    f.project(),
    { name: 'amount', label: 'Amount', type: 'money', required: true, min: 0.01 }, f.currency({ hint: 'Must match the invoice currency.' }),
    { name: 'paid_on', label: 'Paid on', type: 'date', required: true, default: today },
    { name: 'method', label: 'Method', type: 'select', options: METHODS, default: 'bank_transfer', required: true, filter: true },
    { name: 'category', label: 'Revenue category', type: 'select', options: INCOME_CATS, default: 'project_payment', required: true, filter: true },
    { name: 'reference', label: 'Reference', type: 'text' }, f.notes(),
  ],
})
def({
  key: 'invoices', table: 'invoices', source: 'invoice_summary', title: 'Invoices', singular: 'Invoice', icon: FileText, path: '/finance/invoices',
  label: 'number', sort: { field: 'issue_date', dir: 'desc' }, dateField: 'issue_date', search: ['number', 'notes', 'client_name'],
  detailPath: (id) => `/finance/invoices/${id}`,
  columns: ['number', 'client_id', 'project_id', 'issue_date', 'due_date', 'total', 'amount_paid', 'balance', 'effective_status'],
  fields: [
    { name: 'number', label: 'Number', type: 'text', computed: true },
    f.client({ required: true }), f.project(),
    { name: 'issue_date', label: 'Issued', type: 'date', required: true }, { name: 'due_date', label: 'Due', type: 'date', required: true },
    f.currency(),
    { name: 'total', label: 'Total', type: 'money', computed: true },
    { name: 'amount_paid', label: 'Paid', type: 'money', computed: true },
    { name: 'balance', label: 'Balance', type: 'money', computed: true },
    { name: 'effective_status', label: 'Status', type: 'status', computed: true, filter: true, options: ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled'] },
  ],
})
def({
  key: 'rates', table: 'exchange_rates', title: 'Exchange rates', singular: 'Exchange rate', icon: Coins, path: '/settings/rates', label: 'from_currency',
  sort: { field: 'rate_date', dir: 'desc' }, search: ['from_currency', 'to_currency', 'source'], columns: ['rate_date', 'from_currency', 'to_currency', 'rate', 'source'],
  fields: [
    { name: 'from_currency', label: 'From', type: 'currency', required: true, default: 'EUR', filter: true },
    { name: 'to_currency', label: 'To (base)', type: 'currency', required: true, default: 'USD' },
    { name: 'rate', label: 'Rate', type: 'number', required: true, min: 0.00000001, hint: '1 unit of From equals this many units of To.' },
    { name: 'rate_date', label: 'Rate date', type: 'date', required: true, default: today },
    { name: 'source', label: 'Source', type: 'text', placeholder: 'ECB, bank, xe.com…' },
  ],
})

// ───────────── Operations ─────────────
def({
  key: 'maintenance', table: 'maintenance_contracts', title: 'Maintenance', singular: 'Contract', icon: Wrench, path: '/maintenance', label: 'name',
  sort: { field: 'renewal_date', dir: 'asc' }, search: ['name', 'scope', 'notes'],
  columns: ['name', 'client_id', 'application_id', 'contract_type', 'billing_frequency', 'fee', 'renewal_date', 'status'],
  fields: [
    { name: 'name', label: 'Contract name', type: 'text', required: true, wide: true },
    f.client({ required: true }), f.app(),
    { name: 'contract_type', label: 'Type', type: 'select', options: ['maintenance', 'support', 'hosting_management', 'domain_management', 'security', 'backups', 'performance', 'retainer'], default: 'maintenance', required: true, filter: true },
    f.status(['active', 'pending', 'paused', 'expired', 'cancelled'], 'active'),
    { name: 'start_date', label: 'Start', type: 'date', required: true, default: today, group: 'Term' },
    { name: 'end_date', label: 'End', type: 'date', default: () => addDays(365), group: 'Term' },
    { name: 'renewal_date', label: 'Renewal', type: 'date', default: () => addDays(365), group: 'Term' },
    { name: 'billing_frequency', label: 'Billing', type: 'select', options: ['monthly', 'quarterly', 'annual', 'one_time'], default: 'monthly', required: true, group: 'Billing' },
    { name: 'fee', label: 'Fee per period', type: 'money', required: true, default: 0, min: 0, group: 'Billing' }, f.currency({ group: 'Billing' }),
    { name: 'scope', label: 'Service scope', type: 'textarea', wide: true, group: 'Scope' }, f.notes(),
  ],
  related: [
    { resource: 'maintenance_logs', fk: 'contract_id', title: 'Service history' },
    { resource: 'tasks', fk: 'contract_id', title: 'Scheduled tasks' },
    { resource: 'invoices', fk: 'contract_id', title: 'Invoices' },
    { resource: 'documents', fk: 'contract_id', title: 'Documents' },
  ],
})
def({
  key: 'maintenance_logs', table: 'maintenance_logs', title: 'Service history', singular: 'Service entry', icon: ClipboardList, path: '/maintenance-logs',
  label: 'description', sort: { field: 'performed_on', dir: 'desc' }, search: ['description'], columns: ['performed_on', 'contract_id', 'category', 'description', 'hours'],
  fields: [
    { name: 'contract_id', label: 'Contract', type: 'ref', ref: 'maintenance', required: true },
    { name: 'performed_on', label: 'Date', type: 'date', required: true, default: today },
    { name: 'category', label: 'Category', type: 'select', options: ['update', 'security', 'backup', 'performance', 'content', 'bugfix', 'monitoring', 'other'], default: 'update', required: true, filter: true },
    { name: 'hours', label: 'Hours', type: 'number', min: 0 },
    { name: 'description', label: 'Work done', type: 'textarea', required: true, wide: true },
  ],
})
def({
  key: 'subscriptions', table: 'subscriptions', title: 'Subscriptions', singular: 'Subscription', icon: Repeat, path: '/subscriptions', label: 'name',
  sort: { field: 'next_renewal_on', dir: 'asc' }, search: ['name', 'notes'],
  description: 'Recurring tools and services the business pays for.',
  columns: ['name', 'provider_id', 'category', 'cost', 'billing_cycle', 'monthly_equiv', 'next_renewal_on', 'auto_renew', 'status'],
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true }, f.provider(),
    { name: 'category', label: 'Category', type: 'select', options: ['software', 'hosting', 'domain', 'infrastructure', 'api', 'design', 'email', 'other'], default: 'software', required: true, filter: true },
    f.client({ hint: 'Only if this cost is for a specific client.', filter: false }),
    { name: 'cost', label: 'Cost per cycle', type: 'money', required: true, min: 0 }, f.currency(),
    { name: 'billing_cycle', label: 'Cycle', type: 'select', options: ['monthly', 'quarterly', 'annual'], default: 'monthly', required: true, filter: true },
    { name: 'monthly_equiv', label: 'Per month', type: 'money', computed: true, expr: 'monthly_equivalent(t.cost, t.billing_cycle)' },
    { name: 'next_renewal_on', label: 'Next renewal', type: 'date' },
    { name: 'auto_renew', label: 'Auto-renew', type: 'bool', default: true },
    f.status(['active', 'paused', 'cancelled', 'trial'], 'active'), f.notes(),
  ],
  related: [{ resource: 'expenses', fk: 'subscription_id', title: 'Charges' }],
})
def({
  key: 'documents', table: 'documents', title: 'Documents', singular: 'Document', icon: Files, path: '/documents', label: 'title',
  sort: { field: 'created_at', dir: 'desc' }, search: ['title', 'file_name', 'notes'],
  description: 'Metadata and links to files kept in your storage (Drive, Dropbox, R2…).',
  columns: ['title', 'category', 'client_id', 'project_id', 'file_name', 'url', 'created_at'],
  fields: [
    { name: 'title', label: 'Title', type: 'text', required: true, wide: true },
    { name: 'category', label: 'Category', type: 'select', options: ['proposal', 'contract', 'requirements', 'technical', 'deployment', 'architecture', 'invoice', 'maintenance_report', 'design', 'other'], default: 'other', required: true, filter: true },
    { name: 'url', label: 'File link', type: 'url', required: true, hint: 'Use a link that requires sign-in for anything confidential.' },
    { name: 'file_name', label: 'File name', type: 'text' }, { name: 'mime_type', label: 'File type', type: 'text' },
    f.client({ group: 'Attached to' }), f.project({ group: 'Attached to' }), f.app({ group: 'Attached to' }),
    { name: 'contract_id', label: 'Contract', type: 'ref', ref: 'maintenance', group: 'Attached to' },
    { name: 'invoice_id', label: 'Invoice', type: 'ref', ref: 'invoices', group: 'Attached to' },
    { name: 'hosting_account_id', label: 'Hosting account', type: 'ref', ref: 'hosting', group: 'Attached to' },
    { name: 'created_at', label: 'Added', type: 'datetime', computed: true },
    f.notes(),
  ],
})

export const resourceByPath = (path: string) => Object.values(resources).find((r) => r.path === path)
