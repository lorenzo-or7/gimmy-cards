/**
 * Pure helpers for the inventory & finance screens: reporting periods in
 * São Paulo time, cost splitting identical to the server, and Excel-friendly
 * CSV export. The server stays the authority for every number saved;
 * these only drive previews and files.
 */

// ---------------------------------------------------------------------
// Dates (America/Sao_Paulo, no DST since 2019)
// ---------------------------------------------------------------------
const SP_OFFSET = 3 * 3600_000
export const todaySP = (now = Date.now()) => new Date(now - SP_OFFSET).toISOString().slice(0, 10)
export function addDays(d: string, n: number) {
  const t = new Date(d + 'T12:00:00Z')
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86_400_000)

export type PeriodKey = 'today' | '7d' | '30d' | 'month' | 'year' | 'custom'
export const PERIODS: { value: PeriodKey; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'month', label: 'Este mês' },
  { value: 'year', label: 'Este ano' },
  { value: 'custom', label: 'Personalizado' },
]
export function periodRange(key: PeriodKey, custom?: { from: string; to: string }, now = Date.now()) {
  const t = todaySP(now)
  switch (key) {
    case 'today':
      return { from: t, to: t }
    case '7d':
      return { from: addDays(t, -6), to: t }
    case '30d':
      return { from: addDays(t, -29), to: t }
    case 'month':
      return { from: t.slice(0, 8) + '01', to: t }
    case 'year':
      return { from: t.slice(0, 4) + '-01-01', to: t }
    case 'custom': {
      const from = custom?.from || addDays(t, -29)
      const to = custom?.to || t
      return from <= to ? { from, to } : { from: to, to: from }
    }
  }
}

// ---------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------
export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100

/** Same algorithm as public._split: floor cents, remainder on the last part. */
export function splitAmount(total: number, weights: number[]): number[] {
  const n = weights.length
  if (!n) return []
  const w = weights.map((x) => Math.max(0, Number(x) || 0))
  const s = w.reduce((a, b) => a + b, 0)
  const out: number[] = []
  let acc = 0
  for (let i = 0; i < n; i++) {
    const v = i === n - 1 ? round2(total - acc) : s === 0 ? Math.floor((total * 100) / n) / 100 : Math.floor((total * w[i] * 100) / s) / 100
    out.push(v)
    acc = round2(acc + v)
  }
  return out
}

/** Mirrors public._trade_calc for live previews. */
export function tradeMath(givenCosts: number[], cashPaid: number, cashReceived: number, assigned: number[]) {
  const given = round2(givenCosts.reduce((a, b) => a + b, 0))
  const basis = Math.max(0, round2(given + cashPaid - cashReceived))
  const gain = Math.max(0, round2(cashReceived - given - cashPaid))
  const value = round2(assigned.reduce((a, b) => a + (Number(b) || 0), 0))
  return { given_cost: given, cost_basis: basis, realized_gain: gain, received_value: value, allocation: splitAmount(basis, assigned), estimated_difference: round2(value - basis) }
}

export const saleProfit = (price: number, cost: number, expenses: number) => round2(price - cost - expenses)

/** Parses "1.234,56", "1234.56", "R$ 80" -> number (NaN when invalid). */
export function parseMoney(v: string | number | null | undefined): number {
  if (typeof v === 'number') return v
  let s = String(v ?? '').trim().replace(/R\$\s?/i, '').replace(/\s/g, '')
  if (!s) return NaN
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
}

/** Percentage change, null when there is no base to compare with. */
export const change = (cur: number, prev: number) => (prev === 0 ? null : (cur - prev) / Math.abs(prev))

// ---------------------------------------------------------------------
// CSV (Excel pt-BR: ";" separator, decimal comma, UTF-8 with BOM)
// ---------------------------------------------------------------------
/** UTF-8 byte order mark: makes Excel read accents correctly. */
export const BOM = String.fromCharCode(0xfeff)
export type CsvColumn<T> = { label: string; value(row: T): string | number | null | undefined; type?: 'money' | 'date' | 'int' | 'text' }

const csvCell = (v: string | number | null | undefined, type?: CsvColumn<unknown>['type']) => {
  if (v === null || v === undefined) return ''
  let s: string
  if (type === 'money' && v !== '') s = Number(v).toFixed(2).replace('.', ',')
  else if (type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) s = v.slice(0, 10).split('-').reverse().join('/')
  else s = String(v)
  // neutralise spreadsheet formulas in free text
  if (type !== 'money' && type !== 'int' && /^[=+\-@]/.test(s)) s = "'" + s
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv<T>(rows: T[], cols: CsvColumn<T>[]) {
  const head = cols.map((c) => csvCell(c.label)).join(';')
  const body = rows.map((r) => cols.map((c) => csvCell(c.value(r), c.type)).join(';'))
  return BOM + [head, ...body].join('\r\n')
}

export function downloadFile(name: string, content: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
