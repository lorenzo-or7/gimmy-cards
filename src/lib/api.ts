import { getBackend } from './backend'
import { toAppError } from './errors'
import type {
  AcquisitionDetail, AcquisitionKind, AcquisitionListItem, AuditEntry, CardCondition, CardDetail, CardList, CardBase, Dashboard,
  Expense, ExpenseCategory, Facets, Listing, Profile, PublicFacets, PublicItem, ReportKind, Sale, SealedCategory, TeamMember, TradePreview, Unit, UnitStatus,
} from './types'

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const b = await getBackend()
  try {
    return await b.rpc<T>(fn, args)
  } catch (e) {
    throw toAppError(e)
  }
}

/** Postgres numeric arrives as string from PostgREST; normalise recursively. */
const NUMERIC_KEYS = new Set([
  'cost', 'cost_total', 'cost_min', 'cost_max', 'price', 'gross', 'expenses', 'profit', 'total_paid', 'cash_in', 'cash_out',
  'cost_in', 'given_cost', 'received_value', 'realized_gain', 'cash_paid', 'cash_received', 'cost_basis', 'amount',
  'assigned_value', 'book_cost', 'revenue', 'sale_expenses', 'net_revenue', 'cogs', 'other_expenses', 'writeoffs',
  'trade_gain', 'purchases', 'cash_net', 'investment', 'estimated_difference', 'units', 'qty', 'available', 'reserved',
  'sold', 'traded', 'written_off', 'total', 'units_sold', 'sales', 'trades', 'purchase_count', 'cards_count', 'operations',
  'units_in', 'units_out', 'reserved_stale', 'no_photo', 'stale_stock', 'loss_sales', 'card_purchases', 'exp_envio', 'exp_produtos',
  'exp_outros', 'disbursements', 'units_acquired', 'in_purchase', 'in_other', 'in_trade', 'out_sale', 'out_trade', 'out_writeoff', 'ops',
  'given_value', 'received_units', 'listed', 'max_qty',
])
function norm<T>(v: T, numeric = false): T {
  if (v instanceof Date) return v.toISOString().slice(0, 10) as T
  if (typeof v === 'bigint') return Number(v) as T
  if (Array.isArray(v)) return v.map((x) => norm(x, numeric)) as T
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      o[k] = (NUMERIC_KEYS.has(k) || k === 'allocation') && x !== null && x !== undefined && x !== '' && typeof x !== 'object' ? Number(x) : norm(x, k === 'allocation')
    }
    return o as T
  }
  if (numeric && v !== null && v !== undefined && v !== '') return Number(v) as T
  return v
}
const q = async <T,>(fn: string, args?: Record<string, unknown>) => norm(await rpc<T>(fn, args))

export interface UnitInput {
  /** ignored for sealed products */
  condition?: CardCondition
  cost: number
  notes?: string
}
export type CardInput = Partial<Omit<CardBase, 'id' | 'source'>> & { name: string; language: CardBase['language']; api_snapshot?: unknown }
/** Price is required when publish is true; never derived from the cost. */
export interface ListingOnRegister {
  publish: boolean
  price: number
}
export interface AcquisitionInput {
  kind: AcquisitionKind
  client_key: string
  occurred_on: string
  description?: string
  /** listing: V9.2, create/update and publish the marketplace listing in the same operation */
  items: { card_id?: string; card?: CardInput; units: UnitInput[]; listing?: ListingOnRegister }[]
  expenses?: { category: ExpenseCategory; amount: number; description?: string }[]
}
export interface SaleInput {
  client_key: string
  occurred_on: string
  description?: string
  items: { unit_id: string; price: number }[]
  expenses?: { category: ExpenseCategory; amount: number; description?: string }[]
}
export interface TradeInput {
  client_key?: string
  occurred_on?: string
  description?: string
  given_unit_ids: string[]
  /** negotiated value of what Gimmy Cards hands over (information only) */
  given_value?: number
  cash_paid: number
  cash_received: number
  /** assigned_value is per unit; qty defaults to 1 */
  received: { card_id?: string; card?: CardInput; condition?: CardCondition; qty?: number; assigned_value: number; listing?: ListingOnRegister }[]
}
export interface CardFilters {
  search?: string
  language?: string
  condition?: string
  status?: string
  pokemon?: string
  collection?: string
  cost_min?: string
  cost_max?: string
  acquired_from?: string
  acquired_to?: string
  kind?: '' | 'card' | 'sealed'
  category?: '' | SealedCategory
  origin?: '' | 'purchase' | 'manual' | 'trade'
  listed?: '' | 'yes' | 'no'
  sort?: string
  limit?: number
  offset?: number
}

export const api = {
  me: () => q<Profile | null>('get_my_profile'),
  updateMe: (full_name: string, whatsapp: string) => rpc<void>('update_my_profile', { p_full_name: full_name, p_whatsapp: whatsapp, p_notify_prefs: null }),

  // stock
  cards: (f: CardFilters) => q<CardList>('inv_list_cards', { p: f }),
  card: (id: string) => q<CardDetail | null>('inv_get_card', { p_id: id }),
  updateCard: (id: string, p: Partial<CardInput>) => rpc<void>('inv_update_card', { p_id: id, p }),
  facets: () => q<Facets>('inv_facets'),
  unitPicker: (search = '', cardId: string | null = null) => q<Unit[]>('inv_unit_picker', { p_search: search, p_card: cardId }).then((x) => x ?? []),
  updateUnit: (id: string, p: { condition?: CardCondition; cost?: number; notes?: string; front_path?: string | null; back_path?: string | null }) =>
    rpc<void>('inv_update_unit', { p_id: id, p }),
  setUnitStatus: (id: string, status: Exclude<UnitStatus, 'sold' | 'traded'>, note = '') =>
    rpc<void>('inv_set_unit_status', { p_id: id, p_status: status, p_note: note }),

  // operations
  registerAcquisition: (p: AcquisitionInput) => rpc<string>('inv_register_acquisition', { p }),
  cancelAcquisition: (id: string, reason: string) => rpc<void>('inv_cancel_acquisition', { p_id: id, p_reason: reason }),
  acquisitions: (p: { from?: string; to?: string; type?: string } = {}) => q<AcquisitionListItem[]>('inv_list_acquisitions', { p }).then((x) => x ?? []),
  acquisition: (id: string) => q<AcquisitionDetail | null>('inv_get_acquisition', { p_id: id }),
  tradePreview: (p: TradeInput) => q<TradePreview>('inv_trade_preview', { p }),
  registerTrade: (p: TradeInput) => rpc<string>('inv_register_trade', { p }),
  registerSale: (p: SaleInput) => rpc<string>('inv_register_sale', { p }),
  cancelSale: (id: string, reason: string) => rpc<void>('inv_cancel_sale', { p_id: id, p_reason: reason }),
  sales: (p: { from?: string; to?: string; status?: string; search?: string } = {}) => q<Sale[]>('inv_list_sales', { p }).then((x) => x ?? []),
  sale: (id: string) => q<Sale | null>('inv_get_sale', { p_id: id }),
  recordExpense: (p: { client_key: string; occurred_on: string; category: ExpenseCategory; amount: number; description: string; sale_id?: string; acquisition_id?: string; trade_id?: string }) =>
    rpc<string>('fin_record_expense', { p }),
  cancelExpense: (id: string, reason: string) => rpc<void>('fin_cancel_expense', { p_id: id, p_reason: reason, p_cascade: false }),
  expenses: (p: { from?: string; to?: string; category?: string; status?: string } = {}) =>
    q<{ items: Expense[]; by_category: Partial<Record<ExpenseCategory, number>>; card_purchases: number }>('fin_list_expenses', { p }).then((r) => ({
      items: r?.items ?? [],
      card_purchases: Number(r?.card_purchases ?? 0),
      by_category: Object.fromEntries(Object.entries(r?.by_category ?? {}).map(([k, v]) => [k, Number(v)])) as Partial<Record<ExpenseCategory, number>>,
    })),

  // analysis
  dashboard: (from: string, to: string) => q<Dashboard>('fin_dashboard', { p_from: from, p_to: to }),
  audit: (p: { entity?: string; actor?: string; from?: string; to?: string; limit?: number; offset?: number } = {}) =>
    q<{ total: number; items: AuditEntry[] }>('audit_list', { p }),
  report: <T = Record<string, unknown>,>(kind: ReportKind, from?: string, to?: string) =>
    q<T[]>('report_rows', { p_kind: kind, p_from: from ?? null, p_to: to ?? null }).then((x) => x ?? []),

  findApiCards: (ids: string[]) => q<{ id: string; api_id: string; api_lang: string; available: number }[]>('inv_find_api_cards', { p_ids: ids }).then((x) => x ?? []),

  // marketplace (admin)
  listings: (p: { card_id?: string; published?: boolean } = {}) => q<Listing[]>('mkt_admin_listings', { p }).then((x) => x ?? []),
  saveListing: (p: { id?: string; card_id?: string; condition?: CardCondition | null; price: number; description?: string; published?: boolean; featured?: boolean; photo_unit_id?: string; photo_front?: string | null; photo_back?: string | null }) =>
    rpc<string>('mkt_save_listing', { p }),
  setPublished: (id: string, published: boolean) => rpc<void>('mkt_set_published', { p_id: id, p_published: published }),
  updateContact: (p: { whatsapp?: string; instagram?: string }) => rpc<void>('mkt_update_contact', { p }),
  storeContact: () => rpc<{ whatsapp: string; instagram: string } | null>('mkt_contact'),

  // team
  team: () => q<TeamMember[]>('team_list').then((x) => x ?? []),
  grantAccess: (email: string) => rpc<string>('team_grant', { p_email: email }),
  revokeAccess: (id: string) => rpc<void>('team_revoke', { p_user: id }),
}

export interface CatalogFilters {
  search?: string
  kind?: '' | 'card' | 'sealed'
  category?: string
  language?: string
  condition?: string
  pokemon?: string
  collection?: string
  price_min?: string
  price_max?: string
  featured?: boolean
  sort?: 'featured' | 'price_asc' | 'price_desc' | 'name'
  limit?: number
  offset?: number
}

/** Public marketplace: the only calls a visitor (no login) can make. */
export const store = {
  catalog: (p: CatalogFilters) => q<{ total: number; items: PublicItem[] }>('mkt_catalog', { p }).then((r) => ({ total: Number(r?.total ?? 0), items: r?.items ?? [] })),
  item: (id: string) => q<PublicItem | null>('mkt_item', { p_id: id }),
  check: (ids: string[]) => (ids.length ? q<PublicItem[]>('mkt_check', { p_ids: ids }).then((x) => x ?? []) : Promise.resolve([] as PublicItem[])),
  facets: () => q<PublicFacets>('mkt_facets'),
  contact: () => rpc<{ whatsapp: string; instagram: string } | null>('mkt_contact').then((c) => c ?? undefined),
}
