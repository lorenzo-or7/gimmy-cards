/** Shapes returned by the V6 RPC API (inventory & finance). */

export type Role = 'participant' | 'admin' | 'super_admin'
export type CardCondition = 'M' | 'NM' | 'SP' | 'MP' | 'HP' | 'DM'
export type CardLanguage = 'BR' | 'ING' | 'JAP' | 'CNH' | 'OUTRO'
export type UnitStatus = 'available' | 'reserved' | 'sold' | 'traded' | 'written_off'
export type AcquisitionKind = 'purchase' | 'manual' | 'import'
export type ExpenseCategory = 'envio' | 'produtos' | 'outros'
export type ItemKind = 'card' | 'sealed'
export type SealedCategory = 'etb' | 'booster_box' | 'mini_booster_box' | 'collection_box' | 'blister' | 'booster'
export type Availability = 'available' | 'last' | 'unavailable'

export interface Profile {
  id: string
  full_name: string
  whatsapp: string
  role: Role
  email: string
  created_at: string
}

export interface CardBase {
  id: string
  name: string
  pokemon: string
  collection: string
  card_number: string
  language: CardLanguage
  language_note: string
  front_path: string | null
  back_path: string | null
  description: string
  notes: string
  /** V8: card model or sealed product */
  kind: ItemKind
  sealed_category: SealedCategory | null
  source: 'manual' | 'tcgdex'
  api_id: string | null
  api_lang: 'pt' | 'en' | 'ja' | null
  /** TCGdex image base URL (catalog image when no own picture was uploaded) */
  api_image: string | null
}

export interface CardListItem extends CardBase {
  qty: number
  available: number
  reserved: number
  cost_total: number
  cost_min: number
  cost_max: number
  conditions: CardCondition[]
  last_acquired_on: string
  listed: number
}

export interface CardList {
  total: number
  units: number
  cost_total: number
  items: CardListItem[]
}

export interface Unit {
  id: string
  ref: number
  card_id: string
  /** null for sealed products */
  condition: CardCondition | null
  cost: number
  status: UnitStatus
  acquired_on: string
  acquisition_id: string | null
  trade_id: string | null
  assigned_value: number | null
  front_path: string | null
  back_path: string | null
  notes: string
  status_changed_at: string
  created_at: string
  created_by_name: string | null
  source: AcquisitionKind | 'trade'
  source_ref: number
  sale: { id: string; ref: number; price: number; occurred_on: string } | null
  traded_in: { id: string; ref: number; occurred_on: string } | null
  card?: CardBase
  book_cost?: number
}

export interface HistoryEntry {
  at: string
  kind: string
  actor: string | null
  occurred_on?: string
  unit_ref?: number
  from?: string | null
  to?: string | null
  amount?: number | null
  note?: string
  sale_ref?: number | null
  sale_id?: string | null
  trade_ref?: number | null
  trade_id?: string | null
  acquisition_ref?: number | null
  data?: Record<string, unknown>
}

export interface CardDetail extends CardBase {
  created_at: string
  created_by_name: string | null
  updated_at: string
  updated_by_name: string | null
  units: Unit[]
  history: HistoryEntry[]
}

export interface Facets {
  pokemon: string[]
  collections: string[]
  cards: Pick<CardBase, 'id' | 'name' | 'collection' | 'card_number' | 'language' | 'pokemon' | 'front_path' | 'api_image' | 'kind' | 'sealed_category' | 'api_id' | 'api_lang'>[]
}

export interface Sale {
  id: string
  ref: number
  occurred_on: string
  description: string
  status: 'confirmed' | 'cancelled'
  created_at: string
  created_by_name: string | null
  cancel_reason: string | null
  cancelled_at: string | null
  cancelled_by_name: string | null
  units: number
  gross: number
  cost: number
  expenses: number
  profit: number
  cards: string[]
  thumb: string | null
  items?: {
    unit_id: string
    unit_ref: number
    card_id: string
    name: string
    collection: string
    language: CardLanguage
    condition: CardCondition | null
    price: number
    cost: number
    front_path: string | null
  }[]
  expense_items?: Pick<Expense, 'id' | 'ref' | 'category' | 'amount' | 'description' | 'status'>[]
}

export interface AcquisitionListItem {
  type: AcquisitionKind | 'trade'
  id: string
  ref: number
  occurred_on: string
  description: string
  status: 'confirmed' | 'cancelled'
  created_at: string
  created_by_name: string | null
  total_paid: number
  cash_in: number
  cash_out: number
  units_in: number
  units_out: number
  cost_in: number
  given_cost?: number
  received_value?: number
  realized_gain?: number
  expenses: number
  cards: string[]
}

export interface AcquisitionDetail {
  type: AcquisitionKind | 'trade'
  id: string
  ref: number
  occurred_on: string
  description: string
  status: 'confirmed' | 'cancelled'
  created_at: string
  created_by_name: string | null
  total_paid?: number
  cancel_reason?: string | null
  cancelled_by_name?: string | null
  given_cost?: number
  received_value?: number
  cash_paid?: number
  cash_received?: number
  cost_basis?: number
  realized_gain?: number
  received: Unit[]
  given: Unit[]
  expense_items: Pick<Expense, 'id' | 'ref' | 'category' | 'amount' | 'description' | 'status'>[]
}

export interface TradePreview {
  given_cost: number
  given_value: number
  received_units: number
  cash_paid: number
  cash_received: number
  received_value: number
  cost_basis: number
  realized_gain: number
  allocation: number[]
  estimated_difference: number
}

export interface Expense {
  id: string
  ref: number
  occurred_on: string
  category: ExpenseCategory
  legacy_category: string | null
  amount: number
  description: string
  status: 'active' | 'cancelled'
  created_at: string
  created_by_name: string | null
  cancel_reason: string | null
  sale_id: string | null
  sale_ref: number | null
  acquisition_id: string | null
  acquisition_ref: number | null
  trade_id: string | null
  trade_ref: number | null
}

export interface Summary {
  revenue: number
  sale_expenses: number
  net_revenue: number
  cogs: number
  other_expenses: number
  expenses: number
  writeoffs: number
  trade_gain: number
  profit: number
  units_sold: number
  sales: number
  trades: number
  purchases: number
  purchase_count: number
  card_purchases: number
  exp_envio: number
  exp_produtos: number
  exp_outros: number
  disbursements: number
  units_acquired: number
  cash_in: number
  cash_out: number
  cash_net: number
}

export interface Dashboard {
  from: string
  to: string
  prev_from: string
  prev_to: string
  bucket: 'day' | 'month'
  generated_at: string
  current: Summary
  previous: Summary
  stock: { available: number; reserved: number; sold: number; investment: number; cards: number }
  series: { date: string; revenue: number; disbursements: number; profit: number; in_range: boolean }[]
  monthly: { month: string; profit: number; revenue: number; in_range: boolean }[]
  stock_flow: { in_purchase: number; in_other: number; in_trade: number; out_sale: number; out_trade: number; out_writeoff: number }
  by_collection: { label: string; units: number; cost: number }[]
  top_cards: { id: string; name: string; collection: string; front_path: string | null; units: number; revenue: number; profit: number }[]
  recent_sales: Sale[]
  recent_expenses: { id: string; ref: number; occurred_on: string; category: ExpenseCategory; amount: number; description: string; actor: string | null; sale_id: string | null }[]
  recent_moves: { id: number; kind: string; occurred_on: string; unit_ref: number; card_id: string; name: string; amount: number | null; actor: string | null; at: string }[]
  activity: AuditEntry[]
  admins: { id: string; name: string; ops: number; sales: number; last_at: string | null }[]
  alerts: { reserved_stale: number; no_photo: number; stale_stock: number; loss_sales: number }
}

export interface AuditEntry {
  id: number
  action: string
  entity: string
  entity_id: string | null
  data: Record<string, unknown>
  actor: string | null
  actor_id?: string | null
  created_at: string
  label?: string | null
}

export interface TeamMember {
  id: string
  full_name: string
  email: string
  created_at: string
  is_me: boolean
  operations: number
}

export type ReportKind = 'stock' | 'sales' | 'acquisitions' | 'expenses' | 'result' | 'movements' | 'cash'

/** Marketplace listing as the team sees it (admin). */
export interface Listing {
  id: string
  card_id: string
  condition: CardCondition | null
  price: number
  description: string
  published: boolean
  featured: boolean
  published_at: string | null
  updated_at: string
  updated_by_name: string | null
  available: number
  photo_unit_id: string | null
  photo_front: string | null
  photo_back: string | null
  photo_unit_ref: number | null
  photo_unit_live: boolean
  card: CardBase
}

/** Public marketplace item: only public fields (no cost, no ids of units). */
export interface PublicItem {
  id: string
  kind: ItemKind
  name: string
  pokemon: string
  collection: string
  card_number: string
  language: CardLanguage
  language_note: string
  condition: CardCondition | null
  category: SealedCategory | null
  price: number
  description: string
  featured: boolean
  image: string | null
  image_source: 'own' | 'tcgdex' | null
  /** physical photos of the unit chosen for this listing (null when none or that unit left the stock) */
  photos: { front: string | null; back: string | null } | null
  availability: Availability
  max_qty: number
  published_at: string | null
}

export interface PublicFacets {
  pokemon: string[]
  collections: string[]
  languages: CardLanguage[]
  categories: SealedCategory[]
  counts: { card: number; sealed: number }
}
