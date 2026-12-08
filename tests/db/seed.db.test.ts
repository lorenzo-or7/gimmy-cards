import { beforeAll, describe, expect, it } from 'vitest'
import { webcrypto } from 'node:crypto'
import { seedDemo } from '../../src/lib/demo/seed'
import { createDb, type Db } from './harness'

let db: Db
let hebert: string

const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
const daysAgo = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
const n = (v: unknown) => Number(v)

beforeAll(async () => {
  db = await createDb()
  await db.exec(`
    alter table auth.users add column demo_password_hash text, add column demo_label text, add column demo_description text;
    create table public.demo_files (path text primary key, data text not null);
  `)
  const sha256 = async (s: string) =>
    [...new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  await seedDemo({ db, setUser: db.as, sha256 })
  hebert = (await db.one<{ id: string }>(`select id from auth.users where email = 'hebert@demo.gimmy'`)).id
}, 120_000)

describe('demo seed (runs entirely through the real SQL functions)', () => {
  it('has three admins with equal access and one account without access', async () => {
    const roles = await db.query<{ role: string }>(`select p.role from public.profiles p join auth.users u on u.id = p.id where u.demo_label is not null order by u.demo_label`)
    expect(roles.rows.map((r) => r.role)).toEqual(['admin', 'admin', 'admin', 'participant'])
    const names = await db.query<{ full_name: string }>(`select full_name from public.profiles where role = 'admin' order by full_name`)
    expect(names.rows.map((r) => r.full_name)).toEqual(['Ana Diebs', 'Fabricio', 'Hebert'])
    // no fixed demo password is stored
    expect((await db.one<{ n: number }>(`select count(*)::int n from auth.users where demo_password_hash is not null`)).n).toBe(0)
  })

  it('covers every kind of record the meeting walks through', async () => {
    const one = async (sql: string) => n((await db.one<{ n: number }>(sql)).n)
    expect(await one(`select count(*) n from public.inv_units where status = 'available'`)).toBeGreaterThan(10)
    expect(await one(`select count(*) n from public.inv_units where status = 'sold'`)).toBeGreaterThan(10)
    expect(await one(`select count(*) n from public.inv_units where status = 'reserved'`)).toBe(2)
    expect(await one(`select count(*) n from public.inv_units where status = 'traded'`)).toBe(4)
    expect(await one(`select count(*) n from public.inv_units where status = 'written_off'`)).toBe(1)
    expect(await one(`select count(*) n from public.inv_acquisitions where kind = 'purchase'`)).toBe(8)
    expect(await one(`select count(*) n from public.inv_trades`)).toBe(3)
    expect(await one(`select count(*) n from public.fin_expenses`)).toBeGreaterThan(8)
  })

  it('has profitable sales and sales at a loss', async () => {
    await db.as(hebert)
    const sales = await db.rpc<{ profit: string }[]>('inv_list_sales', [{}])
    expect(sales.some((s) => n(s.profit) > 0)).toBe(true)
    expect(sales.filter((s) => n(s.profit) < 0).length).toBe(2)
  })

  it('dashboard numbers equal the sum of the records (30 days)', async () => {
    await db.as(hebert)
    const d = await db.rpc<{ current: Record<string, string>; stock: Record<string, string> }>('fin_dashboard', [daysAgo(29), today()])
    const sum = async (sql: string) => n((await db.one<{ v: string }>(sql, [daysAgo(29), today()])).v)
    const revenue = await sum(`select coalesce(sum(i.price),0) v from public.inv_sales s join public.inv_sale_items i on i.sale_id = s.id where s.status='confirmed' and s.occurred_on between $1 and $2`)
    const cogs = await sum(`select coalesce(sum(i.cost),0) v from public.inv_sales s join public.inv_sale_items i on i.sale_id = s.id where s.status='confirmed' and s.occurred_on between $1 and $2`)
    const exp = await sum(`select coalesce(sum(amount),0) v from public.fin_expenses where status='active' and occurred_on between $1 and $2`)
    expect(n(d.current.revenue)).toBe(revenue)
    expect(n(d.current.cogs)).toBe(cogs)
    expect(n(d.current.expenses)).toBe(exp)
    expect(n(d.current.profit)).toBeCloseTo(revenue - cogs - exp - n(d.current.writeoffs) + n(d.current.trade_gain), 2)
    const inv = n((await db.one<{ v: string }>(`select sum(cost) v from public.inv_units where status in ('available','reserved')`)).v)
    expect(n(d.stock.investment)).toBe(inv)
  })

  it('trades: received items cost exactly what was given plus cash paid minus cash received', async () => {
    const trades = await db.query<{ id: string; given_cost: string; cash_paid: string; cash_received: string; cost_basis: string; book: string; received: string }>(`
      select t.id, t.given_cost, t.cash_paid, t.cash_received, t.cost_basis,
             (select sum(g.book_cost) from public.inv_trade_given g where g.trade_id = t.id) book,
             (select sum(u.cost) from public.inv_units u where u.trade_id = t.id) received
      from public.inv_trades t`)
    expect(trades.rows).toHaveLength(3)
    for (const t of trades.rows) {
      expect(n(t.book)).toBe(n(t.given_cost))
      expect(n(t.cost_basis)).toBeCloseTo(n(t.given_cost) + n(t.cash_paid) - n(t.cash_received), 2)
      expect(n(t.received)).toBeCloseTo(n(t.cost_basis), 2)
    }
    // the three stories in the seed: 610 + 4 + 150 paid; 380 − 60 received; 175 − 40 received
    expect(trades.rows.map((t) => n(t.cost_basis)).sort((a, b) => a - b)).toEqual([135, 320, 764])
  })

  it('dashboard over the whole history equals the records, and stock counts match the units', async () => {
    await db.as(hebert)
    const from = daysAgo(200)
    const d = await db.rpc<{ current: Record<string, string>; stock: Record<string, string> }>('fin_dashboard', [from, today()])
    const sum = async (sql: string) => n((await db.one<{ v: string }>(sql, [from, today()])).v)
    expect(n(d.current.revenue)).toBe(await sum(`select coalesce(sum(i.price),0) v from public.inv_sales s join public.inv_sale_items i on i.sale_id = s.id where s.status='confirmed' and s.occurred_on between $1 and $2`))
    expect(n(d.current.expenses)).toBe(await sum(`select coalesce(sum(amount),0) v from public.fin_expenses where status='active' and occurred_on between $1 and $2`))
    expect(n(d.current.profit)).toBeCloseTo(n(d.current.revenue) - n(d.current.cogs) - n(d.current.expenses) - n(d.current.writeoffs) + n(d.current.trade_gain), 2)
    // the write-off of the damaged Psyduck (cost 4) is in the period
    expect(n(d.current.writeoffs)).toBe(4)
    const count = async (st: string) => n((await db.one<{ v: number }>(`select count(*)::int v from public.inv_units where status = '${st}'`)).v)
    expect(n(d.stock.available)).toBe(await count('available'))
    expect(n(d.stock.reserved)).toBe(await count('reserved'))
  })

  it('today has activity (purchase and sale) and no record is dated in the future', async () => {
    await db.as(hebert)
    const d = await db.rpc<{ current: Record<string, string> }>('fin_dashboard', [today(), today()])
    expect(n(d.current.sales)).toBe(1)
    expect(n(d.current.purchase_count)).toBe(1)
    const future = await db.one<{ n: number }>(`select count(*)::int n from public.audit_log where created_at > now()`)
    expect(future.n).toBe(0)
  })

  it('V8: sealed products, TCGdex cards, cards without image, listed and unlisted items', async () => {
    const one = async (sql: string) => n((await db.one<{ n: number }>(sql)).n)
    expect(await one(`select count(*) n from public.inv_cards where kind = 'sealed'`)).toBeGreaterThanOrEqual(5)
    expect(await one(`select count(*) n from public.inv_cards where source = 'tcgdex' and api_image like 'https://assets.tcgdex.net/%'`)).toBeGreaterThan(10)
    expect(await one(`select count(*) n from public.inv_cards where front_path is null and api_image is null`)).toBeGreaterThan(1)
    expect(await one(`select count(*) n from public.inv_trades where cash_received > 0 and given_value is not null`)).toBe(1)
    // no invented artwork or fake photos (V9)
    expect(await one(`select count(*) n from public.inv_cards where front_path like 'data:image/svg%' or back_path is not null`)).toBe(0)
    expect(await one(`select count(*) n from public.inv_units where front_path is not null or back_path is not null`)).toBe(0)
    expect(await one(`select count(*) n from public.inv_cards where kind = 'sealed' and front_path like '/produtos/%.webp'`)).toBe(5)
    // the same card with units at different costs
    expect(await one(`select count(*) n from (select card_id from public.inv_units where status = 'available' group by card_id having count(distinct cost) > 1) x`)).toBeGreaterThan(0)
    await db.as(null)
    const cat = await db.rpc<{ total: number; items: { kind: string; availability: string }[] }>('mkt_catalog', [{ limit: 60 }])
    expect(n(cat.total)).toBeGreaterThan(10)
    expect(cat.items.some((i) => i.kind === 'sealed')).toBe(true)
    expect(cat.items.every((i) => i.availability !== 'unavailable')).toBe(true)
    expect(await one(`select count(*) n from public.mkt_listings where not published`)).toBe(1)
    // items in stock without a listing stay private
    expect(await one(`select count(*) n from public.inv_cards c where exists (select 1 from public.inv_units u where u.card_id = c.id and u.status = 'available') and not exists (select 1 from public.mkt_listings l where l.card_id = c.id)`)).toBeGreaterThan(0)
  })
})
