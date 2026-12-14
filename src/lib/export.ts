// CSV / Excel exports. Callers pass explicit columns, so secret fields can never leak by accident.
export interface ExportColumn {
  key: string
  label: string
  format?: (row: Record<string, any>) => string | number | null | undefined
}

const SECRET = /(secret|password|api_key|_enc$|vault|token)/i

function cells(rows: Record<string, any>[], cols: ExportColumn[]) {
  const safe = cols.filter((c) => !SECRET.test(c.key))
  return {
    head: safe.map((c) => c.label),
    body: rows.map((r) => safe.map((c) => {
      const v = c.format ? c.format(r) : r[c.key]
      return v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : v
    })),
  }
}

function download(name: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const csvCell = (v: unknown) => {
  let s = String(v)
  if (/^[=+\-@]/.test(s)) s = "'" + s // neutralize spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function exportCsv(name: string, rows: Record<string, any>[], cols: ExportColumn[]) {
  const { head, body } = cells(rows, cols)
  const text = [head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')
  download(`${name}.csv`, 'text/csv;charset=utf-8', '﻿' + text)
}

const xml = (s: unknown) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!)

/** SpreadsheetML 2003 — opens natively in Excel, LibreOffice and Numbers. */
export function exportExcel(name: string, rows: Record<string, any>[], cols: ExportColumn[]) {
  const { head, body } = cells(rows, cols)
  const row = (r: unknown[], header = false) =>
    `<Row>${r.map((v) => {
      const isNum = !header && typeof v === 'number' || (!header && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && v.length < 15)
      return `<Cell${header ? ' ss:StyleID="h"' : ''}><Data ss:Type="${isNum ? 'Number' : 'String'}">${xml(v)}</Data></Cell>`
    }).join('')}</Row>`
  const doc = `<?xml version="1.0"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="h"><Font ss:Bold="1"/></Style></Styles>
<Worksheet ss:Name="${xml(name.slice(0, 31))}"><Table>${row(head, true)}${body.map((r) => row(r)).join('')}</Table></Worksheet>
</Workbook>`
  download(`${name}.xls`, 'application/vnd.ms-excel', doc)
}
