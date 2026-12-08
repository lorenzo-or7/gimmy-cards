/**
 * V9.2: trades (all shapes) and "register + list" in one atomic operation.
 * Runs the real migrations in PGlite.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, expectError, key, type Db } from './harness'

let db: Db
let admin: string
const num = (v: unknown) => Number(v)

async function buy(card: Record<string, unknown>, units: { cost: number; condition?: string }[], listing?: Record<string, unknown>) {
  const id = await db.rpc<string>('inv_register_acquisition', [{ kind: 'purchase', client_key: key(), items: [{ card, units, ...(listing ? { listing } : {}) }] }])
  return (await db.query<{ id: string; card_id: string; cost: string }>(`select id, card_id, cost from public.inv_units where acquisition_id = $1 order by ref`, [id])).rows
}
const status = async (id: string) => (await db.one<{ status: string }>(`select status from public.inv_units where id = $1`, [id])).status
const count = async (sql: string, params: unknown[] = []) => num((await db.one<{ n: string }>(sql, params)).n)
const listingOf = (card: string, cond: string | null) =>
  db.one<{ id: string; price: string; published: boolean } | undefined>(`select id, price, published from public.mkt_listings where card_id = $1 and condition is not distinct from $2::public.card_condition`, [card, cond])
async function publicItem(listing: string) {
  await db.as(null)
  const item = await db.rpc<Record<string, unknown> | null>('mkt_item', [listing])
  await db.as(admin)
  return item
}

beforeAll(async () => {
  db = await createDb()
  admin = await db.createUser('Hebert', 'admin')
  await db.as(admin)
}, 60_000)

describe('V9.2 trades', () => {
  it('card for card: the given unit leaves once, the received card enters as a new unit with the given cost', async () => {
    const [given] = await buy({ name: 'Gengar', language: 'BR' }, [{ cost: 40, condition: 'NM' }])
    const trade = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [given.id], cash_paid: 0, cash_received: 0,
      received: [{ card: { name: 'Lugia V', language: 'ING' }, condition: 'NM', qty: 1, assigned_value: 50 }] }])
    expect(await status(given.id)).toBe('traded')
    expect(await count(`select count(*) n from public.inv_movements where unit_id = $1 and kind = 'trade_out'`, [given.id])).toBe(1)
    const rec = await db.query<{ cost: string }>(`select cost from public.inv_units where trade_id = $1`, [trade])
    expect(rec.rows.map((r) => num(r.cost))).toEqual([40])
    expect(await count(`select count(*) n from public.fin_movements where trade_id = $1`, [trade])).toBe(0)
  })

  it('sealed for cards: one blister out, two different cards in, cost split by negotiated value', async () => {
    const [blister] = await buy({ kind: 'sealed', sealed_category: 'blister', name: 'Blister 151', language: 'BR' }, [{ cost: 60 }])
    const trade = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [blister.id], cash_paid: 0, cash_received: 0,
      received: [
        { card: { name: 'Mew ex', language: 'BR' }, condition: 'NM', qty: 1, assigned_value: 30 },
        { card: { name: 'Alakazam ex', language: 'BR' }, condition: 'SP', qty: 1, assigned_value: 10 },
      ] }])
    expect(await status(blister.id)).toBe('traded')
    const rec = await db.query<{ cost: string; condition: string }>(`select cost, condition from public.inv_units where trade_id = $1 order by ref`, [trade])
    expect(rec.rows.map((r) => [num(r.cost), r.condition])).toEqual([[45, 'NM'], [15, 'SP']])
  })

  it('cash paid by Gimmy: adds to the cost of what comes in, cash out recorded once', async () => {
    const [a, b] = await buy({ name: 'Eevee', language: 'BR' }, [{ cost: 10, condition: 'NM' }, { cost: 12, condition: 'NM' }])
    const trade = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [a.id, b.id], cash_paid: 30, cash_received: 0,
      received: [{ card: { name: 'Umbreon ex', language: 'BR' }, condition: 'NM', qty: 1, assigned_value: 0 }] }])
    const t = await db.one<{ cost_basis: string; realized_gain: string }>(`select cost_basis, realized_gain from public.inv_trades where id = $1`, [trade])
    expect([num(t.cost_basis), num(t.realized_gain)]).toEqual([52, 0])
    const cash = await db.query<{ direction: string; amount: string }>(`select direction, amount from public.fin_movements where trade_id = $1`, [trade])
    expect(cash.rows.map((r) => [r.direction, num(r.amount)])).toEqual([['out', 30]])
  })

  it('cash received by Gimmy: lowers the cost (never below zero) and only the excess is a realized gain', async () => {
    const [given] = await buy({ name: 'Snorlax', language: 'BR' }, [{ cost: 20, condition: 'NM' }])
    const trade = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [given.id], cash_paid: 0, cash_received: 50,
      received: [{ card: { name: 'Pikachu', language: 'BR' }, condition: 'SP', qty: 1, assigned_value: 15 }] }])
    const t = await db.one<{ cost_basis: string; realized_gain: string }>(`select cost_basis, realized_gain from public.inv_trades where id = $1`, [trade])
    expect([num(t.cost_basis), num(t.realized_gain)]).toEqual([0, 30])
    const cash = await db.query<{ direction: string; amount: string }>(`select direction, amount from public.fin_movements where trade_id = $1`, [trade])
    expect(cash.rows.map((r) => [r.direction, num(r.amount)])).toEqual([['in', 50]])
  })

  it('reusing a registered card (card_id) creates a new unit and never touches the units already in stock', async () => {
    const stock = await buy({ name: 'Charizard ex', language: 'BR' }, [{ cost: 200, condition: 'NM' }, { cost: 180, condition: 'NM' }])
    const card = stock[0].card_id
    const [given] = await buy({ name: 'Blastoise', language: 'BR' }, [{ cost: 70, condition: 'NM' }])
    const before = await count(`select count(*) n from public.inv_units where card_id = $1 and status = 'available'`, [card])
    const trade = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [given.id], cash_paid: 0, cash_received: 0,
      received: [{ card_id: card, condition: 'SP', qty: 2, assigned_value: 0 }] }])
    expect(await status(stock[0].id)).toBe('available')
    expect(await status(stock[1].id)).toBe('available')
    expect(await count(`select count(*) n from public.inv_units where card_id = $1 and status = 'available'`, [card])).toBe(before + 2)
    const rec = await db.query<{ cost: string; condition: string; card_id: string }>(`select cost, condition, card_id from public.inv_units where trade_id = $1`, [trade])
    expect(rec.rows.map((r) => [r.card_id, r.condition, num(r.cost)])).toEqual([[card, 'SP', 35], [card, 'SP', 35]])
    expect(await count(`select count(*) n from public.inv_cards where name = 'Charizard ex'`)).toBe(1)
  })

  it('a unit that already left the stock cannot be handed over again', async () => {
    const [given] = await buy({ name: 'Ditto', language: 'BR' }, [{ cost: 5, condition: 'NM' }])
    const p = { given_unit_ids: [given.id], cash_paid: 0, cash_received: 0, received: [{ card: { name: 'Mewtwo', language: 'BR' }, condition: 'NM', assigned_value: 0 }] }
    await db.rpc('inv_register_trade', [{ ...p, client_key: key() }])
    await expectError(db.rpc('inv_register_trade', [{ ...p, client_key: key() }]), 'UNIT_UNAVAILABLE')
  })
})

describe('V9.2 register and list in one operation', () => {
  it('quick entry (TCGdex card) with listing: units enter and the listing is public at the chosen price', async () => {
    const units = await buy({ name: 'Pikachu ex', language: 'BR', api_id: 'sv08-057', api_lang: 'pt' }, [{ cost: 30, condition: 'NM' }, { cost: 30, condition: 'NM' }], { publish: true, price: 79.9 })
    const l = await listingOf(units[0].card_id, 'NM')
    expect(l && [num(l.price), l.published]).toEqual([79.9, true])
    const item = await publicItem(l!.id)
    expect(item).toMatchObject({ name: 'Pikachu ex', price: 79.9, availability: 'available', max_qty: 2 })
  })

  it('full registration with units in two conditions lists each condition, never using the cost as price', async () => {
    const units = await buy({ name: 'Rayquaza VMAX', language: 'ING' }, [{ cost: 100, condition: 'NM' }, { cost: 80, condition: 'SP' }], { publish: true, price: 150 })
    const nm = await listingOf(units[0].card_id, 'NM')
    const sp = await listingOf(units[0].card_id, 'SP')
    expect([num(nm!.price), num(sp!.price)]).toEqual([150, 150])
  })

  it('unchecked listing creates no listing; checked listing without price saves nothing at all', async () => {
    const units = await buy({ name: 'Bulbasaur', language: 'BR' }, [{ cost: 3, condition: 'NM' }], { publish: false, price: 0 })
    expect(await listingOf(units[0].card_id, 'NM')).toBeUndefined()

    const acq = await count(`select count(*) n from public.inv_acquisitions`)
    const unitsBefore = await count(`select count(*) n from public.inv_units`)
    const cashBefore = await count(`select coalesce(sum(amount), 0) n from public.fin_movements`)
    const ck = key()
    await expectError(db.rpc('inv_register_acquisition', [{ kind: 'purchase', client_key: ck, items: [{ card: { name: 'Squirtle', language: 'BR' }, units: [{ cost: 4, condition: 'NM' }], listing: { publish: true } }] }]), 'LISTING_PRICE_REQUIRED')
    expect(await count(`select count(*) n from public.inv_acquisitions`)).toBe(acq)
    expect(await count(`select count(*) n from public.inv_units`)).toBe(unitsBefore)
    expect(await count(`select coalesce(sum(amount), 0) n from public.fin_movements`)).toBe(cashBefore)
    expect(await count(`select count(*) n from public.inv_cards where name = 'Squirtle'`)).toBe(0)
  })

  it('sealed product registered and listed in one step (one listing per product)', async () => {
    const units = await buy({ kind: 'sealed', sealed_category: 'etb', name: 'ETB Coroa Estelar', language: 'BR' }, [{ cost: 250 }, { cost: 250 }], { publish: true, price: 399 })
    const l = await listingOf(units[0].card_id, null)
    expect(num(l!.price)).toBe(399)
    expect(await publicItem(l!.id)).toMatchObject({ kind: 'sealed', max_qty: 2 })
  })

  it('item received in a trade and listed: the blister leaves, both cards enter and are public, costs stay with the trade', async () => {
    const [blister] = await buy({ kind: 'sealed', sealed_category: 'blister', name: 'Blister Fábulas', language: 'BR' }, [{ cost: 40 }])
    const trade = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [blister.id], cash_paid: 0, cash_received: 0,
      received: [
        { card: { name: 'Greninja ex', language: 'BR' }, condition: 'NM', qty: 1, assigned_value: 30, listing: { publish: true, price: 65 } },
        { card: { name: 'Froakie', language: 'BR' }, condition: 'NM', qty: 1, assigned_value: 10, listing: { publish: false } },
      ] }])
    expect(await status(blister.id)).toBe('traded')
    const rec = await db.query<{ card_id: string; cost: string; trade_id: string }>(`select card_id, cost, trade_id from public.inv_units where trade_id = $1 order by ref`, [trade])
    expect(rec.rows.map((r) => num(r.cost))).toEqual([30, 10])
    const gre = await listingOf(rec.rows[0].card_id, 'NM')
    expect(await publicItem(gre!.id)).toMatchObject({ name: 'Greninja ex', price: 65 })
    expect(await listingOf(rec.rows[1].card_id, 'NM')).toBeUndefined()
  })

  it('a trade marked for listing without price is rolled back entirely (given unit stays in stock)', async () => {
    const [given] = await buy({ name: 'Jolteon', language: 'BR' }, [{ cost: 15, condition: 'NM' }])
    const trades = await count(`select count(*) n from public.inv_trades`)
    await expectError(db.rpc('inv_register_trade', [{ client_key: key(), given_unit_ids: [given.id], cash_paid: 10, cash_received: 0,
      received: [{ card: { name: 'Vaporeon', language: 'BR' }, condition: 'NM', assigned_value: 0, listing: { publish: true, price: 0 } }] }]), 'LISTING_PRICE_REQUIRED')
    expect(await status(given.id)).toBe('available')
    expect(await count(`select count(*) n from public.inv_trades`)).toBe(trades)
    expect(await count(`select count(*) n from public.inv_cards where name = 'Vaporeon'`)).toBe(0)
  })

  it('repeating the same operation (same client_key) creates no duplicate units, cash or listings', async () => {
    const ck = key()
    const p = { kind: 'purchase', client_key: ck, items: [{ card: { name: 'Dragonite', language: 'BR' }, units: [{ cost: 20, condition: 'NM' }], listing: { publish: true, price: 45 } }] }
    const a = await db.rpc<string>('inv_register_acquisition', [p])
    const b = await db.rpc<string>('inv_register_acquisition', [{ ...p, items: [{ ...p.items[0], listing: { publish: true, price: 99 } }] }])
    expect(a).toBe(b)
    expect(await count(`select count(*) n from public.inv_units where acquisition_id = $1`, [a])).toBe(1)
    expect(await count(`select count(*) n from public.fin_movements where acquisition_id = $1`, [a])).toBe(1)
    const card = (await db.one<{ card_id: string }>(`select card_id from public.inv_units where acquisition_id = $1`, [a])).card_id
    expect(await count(`select count(*) n from public.mkt_listings where card_id = $1`, [card])).toBe(1)
    expect(num((await listingOf(card, 'NM'))!.price)).toBe(45)

    // a second, different entry of the same item updates the same listing instead of creating another one
    await db.rpc('inv_register_acquisition', [{ kind: 'purchase', client_key: key(), items: [{ card_id: card, units: [{ cost: 22, condition: 'NM' }], listing: { publish: true, price: 49 } }] }])
    expect(await count(`select count(*) n from public.mkt_listings where card_id = $1`, [card])).toBe(1)
    expect(num((await listingOf(card, 'NM'))!.price)).toBe(49)
  })

  it('selling reduces the public availability and the last sale hides the item', async () => {
    const units = await buy({ name: 'Gardevoir ex', language: 'BR' }, [{ cost: 25, condition: 'NM' }, { cost: 25, condition: 'NM' }], { publish: true, price: 60 })
    const l = (await listingOf(units[0].card_id, 'NM'))!
    expect(await publicItem(l.id)).toMatchObject({ availability: 'available', max_qty: 2 })
    await db.rpc('inv_register_sale', [{ client_key: key(), items: [{ unit_id: units[0].id, price: 60 }] }])
    expect(await publicItem(l.id)).toMatchObject({ availability: 'last', max_qty: 1 })
    await expectError(db.rpc('inv_register_sale', [{ client_key: key(), items: [{ unit_id: units[0].id, price: 60 }] }]), 'UNIT_UNAVAILABLE')
    await db.rpc('inv_register_sale', [{ client_key: key(), items: [{ unit_id: units[1].id, price: 60 }] }])
    expect(await publicItem(l.id)).toMatchObject({ availability: 'unavailable', max_qty: 0 })
    await db.as(null)
    const cat = await db.rpc<{ items: { id: string }[] }>('mkt_catalog', [{ search: 'gardevoir' }])
    expect(cat.items).toHaveLength(0)
    await db.as(admin)
  })

  it('visitors never receive costs, profit, unit ids or notes, and cannot call admin functions', async () => {
    const units = await buy({ name: 'Mimikyu', language: 'BR' }, [{ cost: 7.5, condition: 'NM' }], { publish: true, price: 20 })
    const l = (await listingOf(units[0].card_id, 'NM'))!
    await db.as(null)
    const cat = await db.rpc<{ items: Record<string, unknown>[] }>('mkt_catalog', [{}])
    const text = JSON.stringify(cat)
    for (const k of ['"cost"', 'cost_basis', 'profit', 'unit_id', '"notes"', 'assigned_value', 'created_by']) expect(text).not.toContain(k)
    expect(text).not.toContain(units[0].id)
    const item = await db.rpc<Record<string, unknown>>('mkt_item', [l.id])
    expect(Object.keys(item)).not.toContain('cost')
    await expectError(db.rpc('inv_register_acquisition', [{ kind: 'purchase', client_key: key(), items: [{ card: { name: 'X', language: 'BR' }, units: [{ cost: 1 }], listing: { publish: true, price: 5 } }] }]), 'AUTH_REQUIRED')
    await expectError(db.rpc('inv_unit_picker', ['', null]), 'AUTH_REQUIRED')
    await db.as(admin)
  })
})
