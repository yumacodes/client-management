import type { LucideIcon } from 'lucide-react'

export type FieldType =
  | 'text' | 'textarea' | 'email' | 'url' | 'date' | 'datetime' | 'money' | 'number' | 'int'
  | 'select' | 'ref' | 'bool' | 'currency' | 'secret' | 'ip' | 'status'

export interface Field {
  name: string
  label: string
  type: FieldType
  required?: boolean
  options?: readonly string[]
  /** resource key for type 'ref' */
  ref?: string
  /** filter applied to the ref picker options, e.g. only this client's projects */
  refFilter?: { field: string; from: string }
  group?: string
  default?: unknown | (() => unknown)
  hint?: string
  min?: number
  max?: number
  /** wide inputs take two grid columns */
  wide?: boolean
  /** computed / read-only — never written */
  computed?: boolean
  /** SQL expression for computed columns (default: t.<name>) */
  expr?: string
  /** currency column used to format money (default 'currency') */
  currencyField?: string
  /** show as a filter dropdown on the list */
  filter?: boolean
  hideInForm?: boolean
  placeholder?: string
}

export interface Related {
  resource: string
  fk: string
  title: string
}

export interface Resource {
  key: string
  table: string
  /** table or view used for listing (defaults to table) */
  source?: string
  joins?: string
  title: string
  singular: string
  icon: LucideIcon
  path: string
  fields: Field[]
  columns: string[]
  search: string[]
  sort: { field: string; dir: 'asc' | 'desc' }
  label: string
  /** fixed WHERE conditions for resource variants (e.g. expenses) */
  base?: Record<string, unknown>
  archivable?: boolean
  dateField?: string
  related?: Related[]
  readOnlyRow?: (row: Record<string, any>) => string | null
  noCreate?: boolean
  /** custom detail route instead of the generic one */
  detailPath?: (id: string) => string
  description?: string
}
