import type { Availability, CardCondition, CardLanguage, ExpenseCategory, SealedCategory, UnitStatus } from './types'

export const TZ = 'America/Sao_Paulo'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? '—' : brl.format(Number(v)))

const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...o })
const fDateTime = dtf({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const fDateLong = dtf({ weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' })
const fDate = dtf({ day: '2-digit', month: '2-digit', year: 'numeric' })
const fWeekdayTime = dtf({ weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const fTime = dtf({ hour: '2-digit', minute: '2-digit' })

export const dateTime = (iso?: string | null) => (iso ? fDateTime.format(new Date(iso)).replace(',', ' às') : '—')
export const dateLong = (iso?: string | null) => (iso ? fDateLong.format(new Date(iso)) : '—')
export const dateOnly = (iso?: string | null) => (iso ? fDate.format(new Date(iso)) : '—')
export const weekdayTime = (iso?: string | null) => (iso ? fWeekdayTime.format(new Date(iso)).replace(',', '') : '—')
export const timeOnly = (iso?: string | null) => (iso ? fTime.format(new Date(iso)) : '—')

export function relative(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), 'second')
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute')
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour')
  return rtf.format(Math.round(diff / 86_400_000), 'day')
}

export function splitDuration(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000))
  return { d: Math.floor(t / 86400), h: Math.floor((t % 86400) / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 }
}

export const CONDITIONS: { value: CardCondition; label: string; short: string; hint: string }[] = [
  { value: 'M', short: 'M', label: 'Mint', hint: 'Perfeita, sem marcas' },
  { value: 'NM', short: 'NM', label: 'Near Mint', hint: 'Quase perfeita' },
  { value: 'SP', short: 'SP', label: 'Slightly Played', hint: 'Leves sinais de uso' },
  { value: 'MP', short: 'MP', label: 'Moderately Played', hint: 'Uso visível' },
  { value: 'HP', short: 'HP', label: 'Heavily Played', hint: 'Bastante desgaste' },
  { value: 'DM', short: 'DM', label: 'Damaged', hint: 'Danificada' },
]
export const LANGUAGES: { value: CardLanguage; label: string; flag: string; name: string }[] = [
  { value: 'BR', label: 'BR', flag: '🇧🇷', name: 'Português' },
  { value: 'ING', label: 'ING', flag: '🇺🇸', name: 'Inglês' },
  { value: 'JAP', label: 'JAP', flag: '🇯🇵', name: 'Japonês' },
  { value: 'CNH', label: 'CNH', flag: '🇨🇳', name: 'Chinês' },
  { value: 'OUTRO', label: 'Outro', flag: '🌐', name: 'Outro idioma' },
]
export const conditionLabel = (c: CardCondition | null) => (c ? CONDITIONS.find((x) => x.value === c)?.label ?? c : 'Lacrado')
/** Sealed product categories (V8, provisional list to be validated by the team). */
export const SEALED_CATEGORIES: { value: SealedCategory; label: string; short: string }[] = [
  { value: 'etb', label: 'Elite Trainer Box', short: 'ETB' },
  { value: 'booster_box', label: 'Booster Box', short: 'Booster Box' },
  { value: 'mini_booster_box', label: 'Mini Booster Box', short: 'Mini Box' },
  { value: 'collection_box', label: 'Box Colecionável', short: 'Box' },
  { value: 'blister', label: 'Blister', short: 'Blister' },
  { value: 'booster', label: 'Booster avulso', short: 'Booster' },
]
export const sealedLabel = (c: SealedCategory | null | undefined) => SEALED_CATEGORIES.find((x) => x.value === c)?.label ?? 'Produto selado'
export const AVAILABILITY: Record<Availability, string> = { available: 'Disponível', last: 'Última unidade', unavailable: 'Indisponível' }
/** Catalog image of an item: own upload first, then the TCGdex picture. */
export const catalogImage = (c: { front_path?: string | null; api_image?: string | null } | null | undefined) => c?.front_path ?? c?.api_image ?? null
export const languageMeta = (l: CardLanguage) => LANGUAGES.find((x) => x.value === l) ?? LANGUAGES[0]

export const UNIT_STATUS: Record<UnitStatus, string> = {
  available: 'Disponível',
  reserved: 'Reservada',
  sold: 'Vendida',
  traded: 'Entregue em troca',
  written_off: 'Baixada',
}
export const UNIT_STATUS_TONE: Record<UnitStatus, 'success' | 'warning' | 'neutral' | 'accent' | 'danger'> = {
  available: 'success',
  reserved: 'warning',
  sold: 'accent',
  traded: 'neutral',
  written_off: 'danger',
}
/** Expense categories (V7). Card purchases are not expenses: they come from acquisitions. */
export const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string; hint: string }[] = [
  { value: 'envio', label: 'Envios', hint: 'Correios, transportadoras e fretes pagos' },
  { value: 'produtos', label: 'Compra de produtos', hint: 'Embalagens, caixas, plásticos protetores e suprimentos' },
  { value: 'outros', label: 'Outros', hint: 'Gastos que não entram nas outras categorias' },
]
/** Names used before V7, mapped for old history entries. */
const LEGACY_EXPENSE: Record<string, string> = { frete: 'Envios', embalagem: 'Compra de produtos', material: 'Compra de produtos', taxa_venda: 'Outros', operacional: 'Outros', outra: 'Outros' }
export const CARD_PURCHASES_LABEL = 'Compra de estoque'
export const expenseLabel = (c: string) => EXPENSE_CATEGORIES.find((x) => x.value === c)?.label ?? (c === 'cartas' ? CARD_PURCHASES_LABEL : LEGACY_EXPENSE[c] ?? c)
export const ACQ_LABEL: Record<string, string> = { purchase: 'Compra', manual: 'Estoque existente', import: 'Importação', trade: 'Troca' }
/** Human references: C-0007 (purchase), E-0003 (entry/import), T-0002, V-0012, D-0004, #0031 (unit) */
export const refOf = (kind: 'purchase' | 'manual' | 'import' | 'trade' | 'sale' | 'expense' | 'unit', n: number | null | undefined) => {
  if (n === null || n === undefined) return '—'
  const p = String(n).padStart(4, '0')
  return kind === 'unit' ? '#' + p : ({ purchase: 'C-', manual: 'E-', import: 'E-', trade: 'T-', sale: 'V-', expense: 'D-' } as const)[kind] + p
}
/** yyyy-mm-dd (date column) -> dd/mm/aaaa without timezone shifts */
export const day = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—')
export const dayShort = (d?: string | null) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '—')
export const pct = (v: number) => (Number.isFinite(v) ? new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(v) : '—')
export const int = (v: number) => new Intl.NumberFormat('pt-BR').format(v)

export const onlyDigits = (s: string) => s.replace(/\D/g, '')
export function formatPhone(s: string) {
  const d = onlyDigits(s).replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return s
}
export function whatsappLink(phone: string, text: string) {
  let d = onlyDigits(phone)
  if (d && d.length <= 11) d = '55' + d
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}
export const whatsappShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`

/** ISO -> value for <input type="datetime-local"> in São Paulo time */
export function toLocalInput(iso: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso))
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`
}
/** <input type="datetime-local"> value (São Paulo wall clock) -> ISO */
export function fromLocalInput(v: string) {
  // São Paulo has no DST since 2019: fixed UTC-3
  return new Date(`${v}:00-03:00`).toISOString()
}
