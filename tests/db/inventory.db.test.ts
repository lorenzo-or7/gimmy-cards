import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, expectError, key, type Db } from './harness'

let db: Db
let hebert: string
let ana: string
let outsider: string

const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10) // America/Sao_Paulo
const daysAgo = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
const num = (v: unknown) => Number(v)

async function buy(units: { cost: number; condition?: string }[], card: Record<string, unknown> = { name: 'Pikachu', collection: 'Base', language: 'BR' }, on = today()) {
  const id = await db.rpc<string>('inv_register_acquisition', [{
    kind: 'purchase', client_key: key(), occurred_on: on,
    items: [{ card, units: units.map((u) => ({ condition: u.condition ?? 'NM', cost: u.cost })) }],
  }])
  const rows = await db.query<{ id: string; cost: string; card_id: string }>(`select id, cost, card_id from public.inv_units where acquisition_id = $1 order by ref`, [id])
  return { id, units: rows.rows }
}

beforeAll(async () => {
  db = await createDb()
  hebert = await db.createUser('Hebert', 'admin')
  ana = await db.createUser('Ana', 'admin')
  outsider = await db.createUser('Visitante')
}, 60_000)

describe('access control', () => {
  it('anonymous and non-team users cannot read or write', async () => {
    await db.as(null)
    await expectError(db.rpc('inv_list_cards', [{}]), 'AUTH_REQUIRED')
    await db.as(outsider)
    await expectError(db.rpc('inv_list_cards', [{}]), 'FORBIDDEN')
    await expectError(db.rpc('fin_dashboard', [today(), today()]), 'FORBIDDEN')
    await expectError(db.rpc('inv_register_sale', [{ items: [] }]), 'FORBIDDEN')
  })

  it('direct table writes are blocked for API roles (functions only)', async () => {
    await db.as(hebert)
    await db.query('set role authenticated')
    try {
      await expectError(db.query(`insert into public.inv_cards (name, language) values ('x', 'BR')`), 'permission denied')
      await expectError(db.query(`update public.inv_units set cost = 0`), 'permission denied')
    } finally {
      await db.query('reset role')
    }
  })

  it('all admins have the same permissions; nobody changes their own access', async () => {
    await db.as(ana)
    const visitorEmail = (await db.one<{ email: string }>(`select email from auth.users where id = $1`, [outsider])).email
    await db.rpc('team_grant', [visitorEmail])
    expect((await db.one<{ role: string }>(`select role from public.profiles where id = $1`, [outsider])).role).toBe('admin')
    await db.rpc('team_revoke', [outsider])
    expect((await db.one<{ role: string }>(`select role from public.profiles where id = $1`, [outsider])).role).toBe('participant')
    await expectError(db.rpc('team_revoke', [ana]), 'CANNOT_REVOKE_SELF')
  })
})

describe('stock entries', () => {
  it('batch purchase keeps one unit per card with its own cost and a single cash movement', async () => {
    await db.as(hebert)
    const { id, units } = await buy([{ cost: 10 }, { cost: 10 }, { cost: 12.5, condition: 'SP' }])
    expect(units.map((u) => num(u.cost))).toEqual([10, 10, 12.5])
    const a = await db.one<{ total_paid: string; created_by: string }>(`select total_paid, created_by from public.inv_acquisitions where id = $1`, [id])
    expect(num(a.total_paid)).toBe(32.5)
    expect(a.created_by).toBe(hebert)
    const cash = await db.query<{ amount: string; direction: string }>(`select amount, direction from public.fin_movements where acquisition_id = $1`, [id])
    expect(cash.rows).toEqual([{ amount: '32.50', direction: 'out' }])
    // a purchase is never an operating expense
    expect((await db.query(`select 1 from public.fin_expenses where acquisition_id = $1 and category not in ('envio','produtos','outros')`, [id])).rows).toHaveLength(0)
  })

  it('existing stock (manual) creates units without moving cash', async () => {
    await db.as(hebert)
    const id = await db.rpc<string>('inv_register_acquisition', [{ kind: 'manual', items: [{ card: { name: 'Eevee', language: 'JAP' }, units: [{ cost: 30 }] }] }])
    expect((await db.query(`select 1 from public.fin_movements where acquisition_id = $1`, [id])).rows).toHaveLength(0)
  })

  it('the same client key never creates a purchase twice', async () => {
    await db.as(hebert)
    const k = key()
    const payload = { kind: 'purchase', client_key: k, items: [{ card: { name: 'Mew', language: 'ING' }, units: [{ cost: 5 }] }] }
    const a = await db.rpc<string>('inv_register_acquisition', [payload])
    const b = await db.rpc<string>('inv_register_acquisition', [payload])
    expect(a).toBe(b)
    expect((await db.query(`select 1 from public.inv_units where acquisition_id = $1`, [a])).rows).toHaveLength(1)
  })
})

describe('sales and profit', () => {
  it('worked example: bought for 80, sold for 130 with 10 of fees = 40 profit', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 80 }], { name: 'Charizard', collection: 'Obsidian', language: 'ING' })
    const saleId = await db.rpc<string>('inv_register_sale', [{
      client_key: key(), items: [{ unit_id: units[0].id, price: 130 }], expenses: [{ category: 'outros', amount: 10, description: 'Taxa' }],
    }])
    const sale = await db.rpc<Record<string, unknown>>('inv_get_sale', [saleId])
    expect(num(sale.gross)).toBe(130)
    expect(num(sale.cost)).toBe(80)
    expect(num(sale.expenses)).toBe(10)
    expect(num(sale.profit)).toBe(40)
    expect(sale.created_by_name).toBe('Hebert')
  })

  it('partial sale uses the exact cost of the selected units and leaves the rest in stock', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 10 }, { cost: 10 }, { cost: 20 }, { cost: 20 }, { cost: 30 }], { name: 'Bulbasaur', language: 'BR' })
    const saleId = await db.rpc<string>('inv_register_sale', [{ items: [{ unit_id: units[0].id, price: 25 }, { unit_id: units[4].id, price: 45 }] }])
    const sale = await db.rpc<Record<string, unknown>>('inv_get_sale', [saleId])
    expect(num(sale.cost)).toBe(40)
    expect(num(sale.profit)).toBe(30)
    const left = await db.query<{ n: number }>(`select count(*)::int as n from public.inv_units where card_id = $1 and status = 'available'`, [units[0].card_id])
    expect(left.rows[0].n).toBe(3)
  })

  it('a unit cannot be sold twice (no negative stock)', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 15 }], { name: 'Squirtle', language: 'BR' })
    await db.rpc('inv_register_sale', [{ items: [{ unit_id: units[0].id, price: 20 }] }])
    await db.as(ana)
    await expectError(db.rpc('inv_register_sale', [{ items: [{ unit_id: units[0].id, price: 21 }] }]), 'UNIT_UNAVAILABLE')
    await expectError(db.rpc('inv_register_sale', [{ items: [{ unit_id: units[0].id, price: 21 }, { unit_id: units[0].id, price: 21 }] }]), 'DUPLICATE_UNIT')
  })

  it('cancelling a sale returns units to stock and reverses cash and linked expenses on the original date', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 50 }], { name: 'Gengar', language: 'JAP' })
    const saleId = await db.rpc<string>('inv_register_sale', [{ occurred_on: daysAgo(2), items: [{ unit_id: units[0].id, price: 90 }], expenses: [{ category: 'envio', amount: 12 }] }])
    await expectError(db.rpc('inv_cancel_sale', [saleId, '']), 'REASON_REQUIRED')
    await db.rpc('inv_cancel_sale', [saleId, 'Comprador desistiu'])
    expect((await db.one<{ status: string }>(`select status from public.inv_units where id = $1`, [units[0].id])).status).toBe('available')
    const cash = await db.one<{ net: string }>(
      `select sum(case when direction = 'in' then amount else -amount end) as net from public.fin_movements where sale_id = $1 or expense_id in (select id from public.fin_expenses where sale_id = $1)`, [saleId])
    expect(num(cash.net)).toBe(0)
    const dates = await db.query<{ d: string }>(`select distinct occurred_on::text as d from public.fin_movements where sale_id = $1`, [saleId])
    expect(dates.rows.map((r) => r.d)).toEqual([daysAgo(2)])
    // the unit can be sold again
    await db.rpc('inv_register_sale', [{ items: [{ unit_id: units[0].id, price: 95 }] }])
  })
})

describe('trades', () => {
  it('book cost + cash paid becomes the basis of the received cards, split by assigned value', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 40 }, { cost: 20 }], { name: 'Umbreon', language: 'JAP' })
    const payload = {
      given_unit_ids: [units[0].id, units[1].id], cash_paid: 30, cash_received: 0,
      received: [
        { card: { name: 'Lugia', language: 'ING' }, condition: 'NM', assigned_value: 150 },
        { card: { name: 'Ho-Oh', language: 'ING' }, condition: 'SP', assigned_value: 50 },
      ],
    }
    const preview = await db.rpc<Record<string, unknown>>('inv_trade_preview', [payload])
    expect(num(preview.given_cost)).toBe(60)
    expect(num(preview.cost_basis)).toBe(90)
    expect((preview.allocation as number[]).map(num)).toEqual([67.5, 22.5])
    expect(num(preview.realized_gain)).toBe(0)

    const tradeId = await db.rpc<string>('inv_register_trade', [{ ...payload, client_key: key(), description: 'Troca no evento' }])
    const given = await db.query<{ status: string }>(`select status from public.inv_units where id = any($1)`, [[units[0].id, units[1].id]])
    expect(given.rows.every((r) => r.status === 'traded')).toBe(true)
    const received = await db.query<{ cost: string; status: string }>(`select cost, status from public.inv_units where trade_id = $1 order by ref`, [tradeId])
    expect(received.rows.map((r) => [num(r.cost), r.status])).toEqual([[67.5, 'available'], [22.5, 'available']])
    // estimated value (200) is never counted as profit; only the cash paid moves
    const cash = await db.query<{ amount: string; direction: string }>(`select amount, direction from public.fin_movements where trade_id = $1`, [tradeId])
    expect(cash.rows).toEqual([{ amount: '30.00', direction: 'out' }])
    const t = await db.one<{ realized_gain: string }>(`select realized_gain from public.inv_trades where id = $1`, [tradeId])
    expect(num(t.realized_gain)).toBe(0)
  })

  it('cash received above the book cost is the only realised gain', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 10 }], { name: 'Pichu', language: 'BR' })
    const tradeId = await db.rpc<string>('inv_register_trade', [{
      given_unit_ids: [units[0].id], cash_received: 25, received: [{ card: { name: 'Cleffa', language: 'BR' }, assigned_value: 15 }],
    }])
    const t = await db.one<{ cost_basis: string; realized_gain: string }>(`select cost_basis, realized_gain from public.inv_trades where id = $1`, [tradeId])
    expect(num(t.cost_basis)).toBe(0)
    expect(num(t.realized_gain)).toBe(15)
  })

  it('cannot trade a card that already left the stock', async () => {
    await db.as(hebert)
    const { units } = await buy([{ cost: 10 }], { name: 'Togepi', language: 'BR' })
    await db.rpc('inv_register_sale', [{ items: [{ unit_id: units[0].id, price: 12 }] }])
    await expectError(db.rpc('inv_register_trade', [{ given_unit_ids: [units[0].id], received: [{ card: { name: 'X', language: 'BR' } }] }]), 'UNIT_UNAVAILABLE')
  })
})

describe('dashboard and history', () => {
  it('period indicators add up from the records, and the stock investment is the cost still in stock', async () => {
    const fresh = await createDb()
    const admin = await fresh.createUser('Caio', 'admin')
    await fresh.as(admin)
    const a = await fresh.rpc<string>('inv_register_acquisition', [{ kind: 'purchase', occurred_on: today(),
      items: [{ card: { name: 'Pikachu', language: 'BR' }, units: [{ cost: 80 }, { cost: 20 }, { cost: 20 }] }] }])
    const u = (await fresh.query<{ id: string }>(`select id from public.inv_units where acquisition_id = $1 order by ref`, [a])).rows
    await fresh.rpc('inv_register_sale', [{ items: [{ unit_id: u[0].id, price: 130 }], expenses: [{ category: 'outros', amount: 10 }] }])
    await fresh.rpc('fin_record_expense', [{ category: 'produtos', amount: 5, description: 'Sleeves' }])
    await fresh.rpc('inv_set_unit_status', [u[1].id, 'written_off', 'Carta danificada'])
    const d = await fresh.rpc<{ current: Record<string, unknown>; stock: Record<string, unknown>; previous: Record<string, unknown> }>('fin_dashboard', [daysAgo(6), today()])
    expect(num(d.current.revenue)).toBe(130)
    expect(num(d.current.cogs)).toBe(80)
    expect(num(d.current.expenses)).toBe(15)
    expect(num(d.current.writeoffs)).toBe(20)
    expect(num(d.current.profit)).toBe(130 - 10 - 80 - 5 - 20)
    expect(num(d.current.cash_in)).toBe(130)
    expect(num(d.current.cash_out)).toBe(120 + 10 + 5)
    expect(num(d.current.units_sold)).toBe(1)
    expect(num(d.stock.available)).toBe(1)
    expect(num(d.stock.investment)).toBe(20)
    expect(num(d.previous.revenue)).toBe(0)
  })

  it('every operation is in the history with who did it', async () => {
    await db.as(hebert)
    const h = await db.rpc<{ total: number; items: { action: string; actor: string }[] }>('audit_list', [{ limit: 200 }])
    const actions = new Set(h.items.map((i) => i.action))
    for (const a of ['card.created', 'acquisition.created', 'sale.created', 'sale.cancelled', 'trade.created', 'expense.created', 'team.granted']) {
      expect(actions).toContain(a)
    }
    expect(h.items.every((i) => i.actor)).toBe(true)
  })

  it('card edits keep before/after values', async () => {
    await db.as(ana)
    const { units } = await buy([{ cost: 9 }], { name: 'Psyduck', language: 'BR' })
    await db.rpc('inv_update_card', [units[0].card_id, { name: 'Psyduck (alt art)' }])
    const row = await db.one<{ data: { before: { name: string }; after: { name: string } } }>(
      `select data from public.audit_log where action = 'card.updated' and entity_id = $1`, [units[0].card_id])
    expect(row.data.before.name).toBe('Psyduck')
    expect(row.data.after.name).toBe('Psyduck (alt art)')
    await expectError(db.rpc('inv_update_unit', [units[0].id, { cost: -1 }]), 'INVALID_AMOUNT')
  })

  it('a purchase can only be cancelled while its cards are still in stock', async () => {
    await db.as(hebert)
    const one = await buy([{ cost: 7 }], { name: 'Oddish', language: 'BR' })
    await db.rpc('inv_cancel_acquisition', [one.id, 'Lançada em duplicidade'])
    expect((await db.one<{ status: string }>(`select status from public.inv_units where id = $1`, [one.units[0].id])).status).toBe('void')
    const two = await buy([{ cost: 7 }], { name: 'Gloom', language: 'BR' })
    await db.rpc('inv_register_sale', [{ items: [{ unit_id: two.units[0].id, price: 9 }] }])
    await expectError(db.rpc('inv_cancel_acquisition', [two.id, 'Teste']), 'UNITS_ALREADY_USED')
  })

  it('spreadsheet import is no longer callable by API roles (V7)', async () => {
    await db.as(hebert)
    await db.query('set role authenticated')
    try {
      await expectError(db.rpc('inv_import', [{ rows: [{ name: 'X', language: 'BR', cost: '1', quantity: 1 }] }]), 'permission denied')
    } finally {
      await db.query('reset role')
    }
  })
})

describe('V7 finance rules', () => {
  it('expenses use the simplified categories; card purchases must go through acquisitions', async () => {
    await db.as(hebert)
    await expectError(db.rpc('fin_record_expense', [{ category: 'cartas', amount: 50 }]), 'USE_ACQUISITION')
    await expectError(db.rpc('fin_record_expense', [{ category: 'taxa_venda', amount: 5 }]), 'INVALID_CATEGORY')
    await expectError(db.rpc('fin_record_expense', [{ category: 'envio', amount: -5 }]), 'INVALID_AMOUNT')
    await expectError(db.rpc('fin_record_expense', [{ category: 'envio', amount: 0 }]), 'INVALID_AMOUNT')
    const { id } = await buy([{ cost: 30 }], { name: 'Mareep', language: 'BR' })
    const e = await db.rpc<string>('fin_record_expense', [{ category: 'envio', amount: 12, description: 'Correios', acquisition_id: id }])
    expect((await db.one<{ acquisition_id: string }>(`select acquisition_id from public.fin_expenses where id = $1`, [e])).acquisition_id).toBe(id)
  })

  it('disbursements = card purchases + expenses + cash paid in trades; profit only sees card costs when sold', async () => {
    const fresh = await createDb()
    const admin = await fresh.createUser('Fabricio', 'admin')
    await fresh.as(admin)
    const a = await fresh.rpc<string>('inv_register_acquisition', [{ kind: 'purchase', items: [{ card: { name: 'Mew', language: 'BR' }, units: [{ cost: 100 }, { cost: 50 }] }] }])
    const u = (await fresh.query<{ id: string }>(`select id from public.inv_units where acquisition_id = $1 order by ref`, [a])).rows
    await fresh.rpc('fin_record_expense', [{ category: 'envio', amount: 20 }])
    await fresh.rpc('fin_record_expense', [{ category: 'produtos', amount: 10 }])
    await fresh.rpc('inv_register_trade', [{ given_unit_ids: [u[1].id], cash_paid: 15, received: [{ card: { name: 'Pichu', language: 'BR' } }] }])
    await fresh.rpc('inv_register_sale', [{ items: [{ unit_id: u[0].id, price: 160 }] }])
    const d = await fresh.rpc<{ current: Record<string, string>; stock: Record<string, string>; stock_flow: Record<string, number>; top_cards: { name: string; profit: string }[]; monthly: unknown[] }>('fin_dashboard', [today(), today()])
    expect(num(d.current.card_purchases)).toBe(150 + 15)
    expect(num(d.current.exp_envio)).toBe(20)
    expect(num(d.current.exp_produtos)).toBe(10)
    expect(num(d.current.disbursements)).toBe(150 + 15 + 20 + 10)
    expect(num(d.current.profit)).toBe(160 - 100 - 20 - 10)
    expect(num(d.stock.investment)).toBe(65) // Pichu received with basis 50 + 15
    expect(d.stock_flow).toMatchObject({ in_purchase: 2, in_trade: 1, out_sale: 1, out_trade: 1 })
    expect(d.top_cards[0]).toMatchObject({ name: 'Mew' })
    expect(num(d.top_cards[0].profit)).toBe(60)
    expect(d.monthly.length).toBeGreaterThanOrEqual(12)
  })

  it('the retired auction API is closed to API roles', async () => {
    await db.as(hebert)
    await db.query('set role authenticated')
    try {
      await expectError(db.rpc('list_auctions', ['live', 12, 0]), 'permission denied')
      await expectError(db.query('select * from public.app_settings'), 'permission denied')
      await expectError(db.query(`update public.profiles set role = 'admin'`), 'permission denied')
      // the V6/V7 API still works for the team
      expect(await db.rpc('fin_dashboard', [today(), today()])).toBeTruthy()
    } finally {
      await db.query('reset role')
    }
  })
})

describe('read API', () => {
  it('every list, detail and report function answers for a team member', async () => {
    await db.as(hebert)
    const list = await db.rpc<{ total: number; items: { id: string; qty: number }[] }>('inv_list_cards', [{ sort: 'cost_desc', limit: 5 }])
    expect(list.total).toBeGreaterThan(0)
    expect(list.items.length).toBeLessThanOrEqual(5)
    const card = await db.rpc<{ units: unknown[]; history: unknown[] }>('inv_get_card', [list.items[0].id])
    expect(card.units.length).toBeGreaterThan(0)
    expect(card.history.length).toBeGreaterThan(0)
    const filtered = await db.rpc<{ items: { conditions: string[] }[] }>('inv_list_cards', [{ condition: 'SP', status: 'all' }])
    expect(filtered.items.every((i) => i.conditions.includes('SP'))).toBe(true)
    expect((await db.rpc<unknown[]>('inv_unit_picker', ['pika', null])).length).toBeGreaterThan(0)
    expect(await db.rpc<{ cards: unknown[] }>('inv_facets', [])).toHaveProperty('cards')
    const acq = await db.rpc<{ type: string; id: string }[]>('inv_list_acquisitions', [{}])
    expect(new Set(acq.map((a) => a.type))).toEqual(new Set(['purchase', 'manual', 'trade']))
    for (const a of acq.slice(0, 6)) expect(await db.rpc('inv_get_acquisition', [a.id])).toBeTruthy()
    expect((await db.rpc<unknown[]>('inv_list_sales', [{ search: 'char' }])).length).toBe(1)
    expect(await db.rpc('fin_list_expenses', [{}])).toHaveProperty('by_category')
    for (const kind of ['stock', 'sales', 'acquisitions', 'expenses', 'result', 'movements', 'cash']) {
      expect(Array.isArray(await db.rpc('report_rows', [kind, daysAgo(30), today()])), kind).toBe(true)
    }
    const team = await db.rpc<{ full_name: string }[]>('team_list', [])
    expect(team.map((t) => t.full_name)).toEqual(expect.arrayContaining(['Ana', 'Hebert']))
  })
})
