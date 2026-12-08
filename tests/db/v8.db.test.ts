import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, expectError, key, type Db } from './harness'

let db: Db
let hebert: string
let fabricio: string
let outsider: string

const num = (v: unknown) => Number(v)
const TCG = { api_id: 'sv03.5-151', api_lang: 'en', api_image: 'https://assets.tcgdex.net/en/sv/sv03.5/151', name: 'Mew ex', collection: '151', card_number: '151/165', language: 'ING', pokemon: 'Mew' }

async function purchase(card: Record<string, unknown>, units: { cost: number; condition?: string }[]) {
  const id = await db.rpc<string>('inv_register_acquisition', [{ kind: 'purchase', client_key: key(), items: [{ card, units }] }])
  return (await db.query<{ id: string; card_id: string; cost: string; condition: string | null }>(
    `select id, card_id, cost, condition from public.inv_units where acquisition_id = $1 order by ref`, [id])).rows
}

beforeAll(async () => {
  db = await createDb()
  hebert = await db.createUser('Hebert', 'admin')
  fabricio = await db.createUser('Fabricio', 'admin')
  outsider = await db.createUser('Cliente')
}, 60_000)

describe('V8 catalog: TCGdex snapshot and quick entry', () => {
  it('stores the API snapshot and reuses the same model instead of duplicating it', async () => {
    await db.as(hebert)
    const a = await purchase({ ...TCG, api_snapshot: { id: 'sv03.5-151', set: { name: '151' } } }, [{ cost: 40, condition: 'NM' }])
    const b = await purchase(TCG, [{ cost: 55, condition: 'NM' }, { cost: 38, condition: 'SP' }])
    expect(a[0].card_id).toBe(b[0].card_id)
    const c = await db.one<{ source: string; api_image: string; n: number }>(
      `select source, api_image, (select count(*)::int from public.inv_cards where api_id = 'sv03.5-151') n from public.inv_cards where id = $1`, [a[0].card_id])
    expect(c).toMatchObject({ source: 'tcgdex', api_image: TCG.api_image, n: 1 })
    // the same TCGdex id in another language is another model
    const ja = await purchase({ ...TCG, api_lang: 'ja', language: 'JAP', api_image: '' }, [{ cost: 20, condition: 'NM' }])
    expect(ja[0].card_id).not.toBe(a[0].card_id)
  })

  it('rejects images from other hosts and unknown API languages', async () => {
    await db.as(hebert)
    await expectError(purchase({ ...TCG, api_id: 'x-1', api_image: 'https://evil.example/a.png' }, [{ cost: 1 }]), 'INVALID_IMAGE')
    await expectError(purchase({ ...TCG, api_id: 'x-1', api_lang: 'fr' }, [{ cost: 1 }]), 'INVALID_REQUEST')
  })

  it('manual cards (promos without API match) keep working with or without photo', async () => {
    await db.as(hebert)
    const u = await purchase({ name: 'Pikachu Promo 30 anos', language: 'BR', collection: 'Promo' }, [{ cost: 25, condition: 'M' }])
    expect((await db.one<{ source: string }>(`select source from public.inv_cards where id = $1`, [u[0].card_id])).source).toBe('manual')
  })

  it('batch entry keeps one traceable unit per item with its own cost', async () => {
    await db.as(fabricio)
    const u = await purchase({ ...TCG, api_id: 'swsh7-215', api_image: '', name: 'Umbreon VMAX' }, [{ cost: 300, condition: 'NM' }, { cost: 300, condition: 'NM' }, { cost: 280, condition: 'SP' }])
    expect(u.map((x) => num(x.cost))).toEqual([300, 300, 280])
    const author = await db.one<{ n: number }>(`select count(*)::int n from public.inv_units where id = any($1::uuid[]) and created_by = $2`, [u.map((x) => x.id), fabricio])
    expect(author.n).toBe(3)
    const found = await db.rpc<{ api_id: string; available: number }[]>('inv_find_api_cards', [['swsh7-215', 'nope']])
    expect(found).toHaveLength(1)
    expect(num(found[0].available)).toBe(3)
  })
})

describe('V8 sealed products', () => {
  it('registers sealed products without condition, sells part of them and filters the stock by kind', async () => {
    await db.as(hebert)
    const u = await purchase({ kind: 'sealed', sealed_category: 'etb', name: 'ETB Fábulas Nebulosas', language: 'BR' }, [{ cost: 260 }, { cost: 260 }, { cost: 250 }])
    expect(u.every((x) => x.condition === null)).toBe(true)
    await db.rpc('inv_register_sale', [{ client_key: key(), items: [{ unit_id: u[0].id, price: 340 }] }])
    const list = await db.rpc<{ items: { id: string; kind: string; available: number; conditions: string[] }[] }>('inv_list_cards', [{ kind: 'sealed' }])
    expect(list.items).toHaveLength(1)
    expect(list.items[0]).toMatchObject({ kind: 'sealed', conditions: [] })
    expect(num(list.items[0].available)).toBe(2)
    const cards = await db.rpc<{ items: { kind: string }[] }>('inv_list_cards', [{ kind: 'card' }])
    expect(cards.items.every((c) => c.kind === 'card')).toBe(true)
  })

  it('requires a category for sealed products and a condition for cards', async () => {
    await db.as(hebert)
    await expectError(purchase({ kind: 'sealed', name: 'Caixa sem categoria', language: 'BR' }, [{ cost: 10 }]), 'CATEGORY_REQUIRED')
    const c = await purchase({ name: 'Carta qualquer', language: 'BR' }, [{ cost: 10, condition: 'NM' }])
    await expectError(db.query(`update public.inv_units set condition = null where id = $1`, [c[0].id]), 'CONDITION_REQUIRED')
  })
})

describe('V8 mixed trades', () => {
  it('card for sealed product + cash received: one atomic operation, cost basis never from estimated value', async () => {
    await db.as(hebert)
    const [given] = await purchase({ name: 'Charizard ex', language: 'ING' }, [{ cost: 150, condition: 'NM' }])
    const trade = await db.rpc<string>('inv_register_trade', [{
      client_key: key(), given_unit_ids: [given.id], given_value: 300, cash_paid: 0, cash_received: 80,
      received: [
        { card: { kind: 'sealed', sealed_category: 'booster_box', name: 'Booster Box Coroa Estelar', language: 'BR' }, qty: 1, assigned_value: 160 },
        { card: { name: 'Pikachu', language: 'BR' }, condition: 'NM', qty: 2, assigned_value: 30 },
      ],
    }])
    const t = await db.one<Record<string, string>>(`select * from public.inv_trades where id = $1`, [trade])
    expect(num(t.given_value)).toBe(300)
    expect(num(t.received_value)).toBe(220)
    expect(num(t.cost_basis)).toBe(70) // 150 book cost − 80 received
    expect(num(t.realized_gain)).toBe(0)
    const rec = await db.query<{ cost: string; condition: string | null }>(`select cost, condition from public.inv_units where trade_id = $1 order by ref`, [trade])
    expect(rec.rows).toHaveLength(3)
    expect(rec.rows.reduce((s, r) => s + num(r.cost), 0)).toBeCloseTo(70, 2)
    expect(rec.rows[0].condition).toBeNull()
    const cash = await db.one<{ v: string }>(`select sum(amount) v from public.fin_movements where trade_id = $1 and direction = 'in'`, [trade])
    expect(num(cash.v)).toBe(80)
  })

  it('product for product without cash, and sealed given away leaves the stock', async () => {
    await db.as(hebert)
    const [box] = await purchase({ kind: 'sealed', sealed_category: 'blister', name: 'Blister Triplo', language: 'BR' }, [{ cost: 45 }])
    const t = await db.rpc<string>('inv_register_trade', [{ client_key: key(), given_unit_ids: [box.id], cash_paid: 0, cash_received: 0,
      received: [{ card: { kind: 'sealed', sealed_category: 'booster', name: 'Booster avulso 151', language: 'ING' }, qty: 3, assigned_value: 0 }] }])
    expect((await db.one<{ status: string }>(`select status from public.inv_units where id = $1`, [box.id])).status).toBe('traded')
    const costs = await db.query<{ cost: string }>(`select cost from public.inv_units where trade_id = $1`, [t])
    expect(costs.rows.map((r) => num(r.cost)).reduce((a, b) => a + b, 0)).toBeCloseTo(45, 2)
  })

  it('refuses ambiguous cash direction, invalid quantities and partial failures leave nothing behind', async () => {
    await db.as(hebert)
    const [g] = await purchase({ name: 'Gengar', language: 'BR' }, [{ cost: 20, condition: 'NM' }])
    const base = { given_unit_ids: [g.id], received: [{ card: { name: 'Haunter', language: 'BR' }, condition: 'NM', assigned_value: 10 }] }
    await expectError(db.rpc('inv_register_trade', [{ ...base, cash_paid: 10, cash_received: 5 }]), 'CASH_BOTH_WAYS')
    await expectError(db.rpc('inv_register_trade', [{ ...base, received: [{ ...base.received[0], qty: 0 }] }]), 'INVALID_QUANTITY')
    const before = await db.one<{ n: number }>(`select count(*)::int n from public.inv_units`)
    await expectError(db.rpc('inv_register_trade', [{ ...base, received: [base.received[0], { card: { kind: 'sealed', name: 'Sem categoria', language: 'BR' } }] }]), 'CATEGORY_REQUIRED')
    expect((await db.one<{ n: number }>(`select count(*)::int n from public.inv_units`)).n).toBe(before.n)
    expect((await db.one<{ status: string }>(`select status from public.inv_units where id = $1`, [g.id])).status).toBe('available')
  })
})

describe('V8 marketplace', () => {
  let cardId: string
  let units: { id: string }[]
  let listing: string

  it('only team members manage listings; publishing requires an available unit and a price', async () => {
    await db.as(hebert)
    units = await purchase({ name: 'Lugia V', collection: 'Silver Tempest', card_number: '186/195', language: 'ING', pokemon: 'Lugia' }, [{ cost: 400, condition: 'NM' }, { cost: 380, condition: 'NM' }])
    cardId = (await db.one<{ card_id: string }>(`select card_id from public.inv_units where id = $1`, [units[0].id])).card_id
    await expectError(db.rpc('mkt_save_listing', [{ card_id: cardId, condition: 'NM', price: 0 }]), 'PRICE_REQUIRED')
    await expectError(db.rpc('mkt_save_listing', [{ card_id: cardId, price: 500 }]), 'CONDITION_REQUIRED')
    await expectError(db.rpc('mkt_save_listing', [{ card_id: cardId, condition: 'SP', price: 500 }]), 'NOT_AVAILABLE')
    listing = await db.rpc<string>('mkt_save_listing', [{ card_id: cardId, condition: 'NM', price: 650, description: 'Carta conferida' }])
    // saving again updates the same listing (one per item and condition) and never touches the cost
    expect(await db.rpc<string>('mkt_save_listing', [{ card_id: cardId, condition: 'NM', price: 620 }])).toBe(listing)
    const costs = await db.query<{ cost: string }>(`select cost from public.inv_units where card_id = $1 order by ref`, [cardId])
    expect(costs.rows.map((r) => num(r.cost))).toEqual([400, 380])
    await db.as(outsider)
    await expectError(db.rpc('mkt_save_listing', [{ card_id: cardId, condition: 'NM', price: 1 }]), 'FORBIDDEN')
    await db.as(null)
    await expectError(db.rpc('mkt_admin_listings', [{}]), 'AUTH_REQUIRED')
  })

  it('visitors see only public fields of published, available listings', async () => {
    await db.as(null)
    const cat = await db.rpc<{ total: number; items: Record<string, unknown>[] }>('mkt_catalog', [{ search: 'lugia' }])
    expect(num(cat.total)).toBe(1)
    const item = cat.items[0]
    expect(item).toMatchObject({ id: listing, name: 'Lugia V', condition: 'NM', availability: 'available', max_qty: 2 })
    expect(num(item.price)).toBe(620)
    const text = JSON.stringify(cat)
    for (const secret of ['cost', '400', '380', 'notes', 'created_by', 'unit', 'profit', 'acquisition']) expect(text).not.toContain(secret)
  })

  it('availability follows the real stock: reserved and sold units are never offered', async () => {
    await db.as(hebert)
    await db.rpc('inv_set_unit_status', [units[0].id, 'reserved', 'Separada para cliente'])
    await db.as(null)
    expect((await db.rpc<Record<string, unknown>>('mkt_item', [listing])).availability).toBe('last')
    await db.as(hebert)
    await db.rpc('inv_register_sale', [{ client_key: key(), items: [{ unit_id: units[1].id, price: 600 }] }])
    await db.as(null)
    expect((await db.rpc<Record<string, unknown>>('mkt_item', [listing])).availability).toBe('unavailable')
    const cat = await db.rpc<{ total: number }>('mkt_catalog', [{ search: 'lugia' }])
    expect(num(cat.total)).toBe(0)
    const check = await db.rpc<Record<string, unknown>[]>('mkt_check', [[listing]])
    expect(check[0]).toMatchObject({ availability: 'unavailable', max_qty: 0 })
  })

  it('unpublished listings disappear from every public call, stock stays untouched', async () => {
    await db.as(hebert)
    await db.rpc('inv_set_unit_status', [units[0].id, 'available', ''])
    await db.rpc('mkt_set_published', [listing, false])
    await db.as(null)
    expect(await db.rpc('mkt_item', [listing])).toBeNull()
    expect(await db.rpc('mkt_check', [[listing]])).toEqual([])
    expect((await db.one<{ status: string }>(`select status from public.inv_units where id = $1`, [units[0].id])).status).toBe('available')
    await db.as(hebert)
    await db.rpc('mkt_set_published', [listing, true])
    const audit = await db.query<{ action: string }>(`select action from public.audit_log where entity = 'listing' order by id`)
    expect(audit.rows.map((r) => r.action)).toEqual(['listing.created', 'listing.updated', 'listing.unpublished', 'listing.published'])
  })

  it('anonymous visitors cannot read tables or call admin functions (API roles)', async () => {
    await db.as(null)
    await db.query('set role anon')
    try {
      for (const t of ['mkt_listings', 'inv_cards', 'inv_units', 'fin_movements', 'inv_sales'])
        await expectError(db.query(`select * from public.${t}`), 'permission denied')
      await expectError(db.query(`select public.inv_list_cards('{}'::jsonb)`), 'permission denied')
      await expectError(db.query(`select public.mkt_save_listing('{}'::jsonb)`), 'permission denied')
      await expectError(db.query(`select public._mkt_available(gen_random_uuid(), null)`), 'permission denied')
      const ok = await db.query<{ r: { total: number } }>(`select public.mkt_catalog('{}'::jsonb) r`)
      expect(num(ok.rows[0].r.total)).toBeGreaterThan(0)
      await expectError(db.query(`insert into public.mkt_listings (card_id, price) values (gen_random_uuid(), 1)`), 'permission denied')
    } finally {
      await db.query('reset role')
    }
  })

  it('sealed listings have no condition and show up in the sealed filter', async () => {
    await db.as(hebert)
    const [b] = await purchase({ kind: 'sealed', sealed_category: 'mini_booster_box', name: 'Mini Booster Box Brilho', language: 'BR' }, [{ cost: 90 }])
    const card = (await db.one<{ card_id: string }>(`select card_id from public.inv_units where id = $1`, [b.id])).card_id
    await db.rpc('mkt_save_listing', [{ card_id: card, condition: 'NM', price: 140 }])
    await db.as(null)
    const cat = await db.rpc<{ items: Record<string, unknown>[] }>('mkt_catalog', [{ kind: 'sealed' }])
    expect(cat.items.map((i) => i.name)).toContain('Mini Booster Box Brilho')
    expect(cat.items.find((i) => i.name === 'Mini Booster Box Brilho')).toMatchObject({ condition: null, category: 'mini_booster_box', availability: 'last' })
    const f = await db.rpc<{ categories: string[] }>('mkt_facets', [])
    expect(f.categories).toContain('mini_booster_box')
  })
})
