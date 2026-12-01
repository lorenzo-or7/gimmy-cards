/**
 * DEMO data (fictitious, clearly labelled). Every record is created through
 * the real SQL functions (acquisitions, trades, sales, expenses, write-offs),
 * so the dashboard numbers are exactly what those records add up to.
 * Operations are spread over the last ~4 months; after each one its
 * timestamps are moved to the day it "happened" so the history reads naturally.
 */
import type { PGliteInterface } from '@electric-sql/pglite'

interface Ctx {
  db: PGliteInterface
  setUser(id: string | null): Promise<void>
  sha256?(s: string): Promise<string>
}

type Lang = 'BR' | 'ING' | 'JAP' | 'CNH'
type Cond = 'M' | 'NM' | 'SP' | 'MP' | 'HP' | 'DM'
/**
 * photo: false = no image at all ("Sem imagem" placeholder);
 * api = card identified on TCGdex (real id + image URL, checked on 25/11/2026);
 * cards without api keep a generated picture as their own catalog image.
 */
interface CardSeed { name: string; pokemon: string; collection: string; card_number: string; language: Lang; photo?: boolean; api?: ['pt' | 'en' | 'ja', string, string] }
const TCG = 'https://assets.tcgdex.net/'

const C: Record<string, CardSeed> = {
  umbreon: { name: 'Umbreon VMAX (Alt Art)', pokemon: 'Umbreon', collection: 'Evolving Skies', card_number: '215/203', language: 'ING', api: ['en', 'swsh7-215', 'en/swsh/swsh7/215'] },
  charizard: { name: 'Charizard ex', pokemon: 'Charizard', collection: 'Obsidian Flames', card_number: '125/197', language: 'ING', api: ['en', 'sv03-125', 'en/sv/sv03/125'] },
  lugia: { name: 'Lugia V (Alt Art)', pokemon: 'Lugia', collection: 'Silver Tempest', card_number: '186/195', language: 'ING', api: ['en', 'swsh12-186', 'en/swsh/swsh12/186'] },
  gengar: { name: 'Gengar VMAX (Alt Art)', pokemon: 'Gengar', collection: 'Fusion Strike', card_number: '271/264', language: 'ING' },
  pikachu: { name: 'Pikachu', pokemon: 'Pikachu', collection: '151', card_number: '025/165', language: 'BR', api: ['pt', 'sv03.5-025', 'pt/sv/sv03.5/025'] },
  mewtwo: { name: 'Mewtwo ex', pokemon: 'Mewtwo', collection: '151', card_number: '150/165', language: 'BR', api: ['pt', 'sv03.5-150', 'pt/sv/sv03.5/150'] },
  iono: { name: 'Iono (Full Art)', pokemon: '', collection: 'Paldea Evolved', card_number: '254/193', language: 'ING', photo: false, api: ['en', 'sv02-254', 'en/sv/sv02/254'] },
  psyduck: { name: 'Psyduck', pokemon: 'Psyduck', collection: '151', card_number: '054/165', language: 'BR', api: ['pt', 'sv03.5-054', 'pt/sv/sv03.5/054'] },
  magikarp: { name: 'Magikarp (Illustration Rare)', pokemon: 'Magikarp', collection: 'Paldea Evolved', card_number: '203/193', language: 'ING', api: ['en', 'sv02-203', 'en/sv/sv02/203'] },
  snorlax: { name: 'Snorlax', pokemon: 'Snorlax', collection: 'Escarlate e Violeta 151', card_number: '143/165', language: 'BR', photo: false },
  bulbasaur: { name: 'Bulbasaur', pokemon: 'Bulbasaur', collection: '151', card_number: '001/165', language: 'BR', api: ['pt', 'sv03.5-001', 'pt/sv/sv03.5/001'] },
  squirtle: { name: 'Squirtle', pokemon: 'Squirtle', collection: '151', card_number: '007/165', language: 'BR', api: ['pt', 'sv03.5-007', 'pt/sv/sv03.5/007'] },
  rayquaza: { name: 'Rayquaza VMAX (Alt Art)', pokemon: 'Rayquaza', collection: 'Evolving Skies', card_number: '218/203', language: 'ING', api: ['en', 'swsh7-218', 'en/swsh/swsh7/218'] },
  dragonite: { name: 'Dragonite V (Alt Art)', pokemon: 'Dragonite', collection: 'Evolving Skies', card_number: '192/203', language: 'ING', api: ['en', 'swsh7-192', 'en/swsh/swsh7/192'] },
  mew: { name: 'Mew ex (Special Illustration Rare)', pokemon: 'Mew', collection: '151', card_number: '205/165', language: 'ING', api: ['en', 'sv03.5-205', 'en/sv/sv03.5/205'] },
  eevee: { name: 'Eevee', pokemon: 'Eevee', collection: 'Terastal Festival ex', card_number: '137/187', language: 'JAP' },
  greninja: { name: 'Greninja ex (Special Illustration Rare)', pokemon: 'Greninja', collection: 'Twilight Masquerade', card_number: '214/167', language: 'ING', api: ['en', 'sv06-214', 'en/sv/sv06/214'] },
  charmander: { name: 'Charmander', pokemon: 'Charmander', collection: 'Pokémon Card 151', card_number: '004/165', language: 'JAP', api: ['ja', 'SV2a-004', 'ja/SV/SV2a/004'] },
  gardevoir: { name: 'Gardevoir ex', pokemon: 'Gardevoir', collection: 'Scarlet & Violet', card_number: '086/198', language: 'ING', photo: false },
  sylveon: { name: 'Sylveon V', pokemon: 'Sylveon', collection: 'Gem Pack Vol. 2', card_number: '035/100', language: 'CNH' },
  ninetales: { name: 'Ninetales', pokemon: 'Ninetales', collection: 'Pokémon Card 151', card_number: '038/165', language: 'JAP', photo: false },
  pikachuex: { name: 'Pikachu ex (Special Illustration Rare)', pokemon: 'Pikachu', collection: 'Surging Sparks', card_number: '238/191', language: 'ING', api: ['en', 'sv08-238', 'en/sv/sv08/238'] },
  vulpix: { name: 'Vulpix', pokemon: 'Vulpix', collection: '151', card_number: '037/165', language: 'BR', api: ['pt', 'sv03.5-037', 'pt/sv/sv03.5/037'] },
}

/** Sealed products (V8). */
/** Sealed products (V8). Images are the real product photos sent by the owner (public/produtos); the Pikachu box has none. */
const S: Record<string, { name: string; sealed_category: string; language: Lang; collection: string; image?: string }> = {
  etb: { name: 'Elite Trainer Box Fábulas Nebulosas', sealed_category: 'etb', language: 'BR', collection: 'Fábulas Nebulosas', image: '/produtos/etb-fabulas-nebulosas.webp' },
  bbox: { name: 'Booster Box Surging Sparks (36 boosters)', sealed_category: 'booster_box', language: 'ING', collection: 'Surging Sparks', image: '/produtos/booster-box-surging-sparks.webp' },
  mini: { name: 'Mini Booster Box Terastal Festival', sealed_category: 'mini_booster_box', language: 'JAP', collection: 'Terastal Festival ex', image: '/produtos/mini-booster-box-terastal-festival.webp' },
  blister: { name: 'Blister Triplo 151', sealed_category: 'blister', language: 'BR', collection: '151', image: '/produtos/blister-triplo-151.webp' },
  booster: { name: 'Booster avulso Coroa Estelar', sealed_category: 'booster', language: 'BR', collection: 'Coroa Estelar', image: '/produtos/booster-coroa-estelar.webp' },
  box: { name: 'Box Coleção Especial Pikachu', sealed_category: 'collection_box', language: 'BR', collection: '' },
}

export async function seedDemo({ db, setUser }: Ctx) {
  const q = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows
  const call = async <T,>(fn: string, arg: unknown) => (await q<{ r: T }>(`select public.${fn}($1) as r`, [JSON.stringify(arg)]))[0]?.r as T

  // ---- people (all admins have the same permissions) ---------------------
  // Demo profiles have NO password (demo_password_hash stays null): they are
  // entered only through the clearly marked demo buttons, so no credential
  // lives in the code. Real accounts are invited through Supabase Auth.
  const mkUser = async (name: string, email: string, label: string, description: string, admin: boolean) => {
    const [u] = await q<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data, demo_label, demo_description) values ($1, $2, $3, $4) returning id`,
      [email, JSON.stringify({ full_name: name }), label, description])
    if (admin) await q(`update public.profiles set role = 'admin' where id = $1`, [u.id])
    return u.id
  }
  await setUser(null)
  const hebert = await mkUser('Hebert', 'hebert@demo.gimmy', '1 · Hebert', 'Administrador · perfil de demonstração', true)
  const ana = await mkUser('Ana Diebs', 'ana@demo.gimmy', '2 · Ana Diebs', 'Administradora · perfil de demonstração', true)
  const fabricio = await mkUser('Fabricio', 'fabricio@demo.gimmy', '3 · Fabricio', 'Administrador · perfil de demonstração', true)
  await mkUser('Visitante', 'visitante@demo.gimmy', '4 · Conta sem acesso', 'Mostra o bloqueio de quem não é da equipe', false)

  // ---- time helpers ----------------------------------------------------------
  const DAY = 86_400_000
  const spDate = (daysAgo: number) => new Date(Date.now() - 3 * 3600_000 - daysAgo * DAY).toISOString().slice(0, 10)
  const ids = new Map<string, string>() // seed key -> card id
  const card = (k: string) => {
    if (ids.has(k)) return { card_id: ids.get(k) }
    const { api, photo, ...base } = C[k]
    if (api)
      return { card: { ...base, api_lang: api[0], api_id: api[1], api_image: TCG + api[2], api_snapshot: { id: api[1], lang: api[0], source: 'tcgdex.net', demo: true }, description: 'Registro de demonstração.' } }
    // no invented artwork: cards without a TCGdex image show the "Sem imagem" placeholder
    void photo
    return { card: { ...base, description: 'Registro de demonstração.' } }
  }
  const remember = async () => {
    for (const r of await q<{ id: string; name: string; collection: string }>(`select id, name, collection from public.inv_cards`)) {
      const k = Object.keys(C).find((x) => C[x].name === r.name && C[x].collection === r.collection) ?? Object.keys(S).find((x) => S[x].name === r.name)
      if (k) ids.set(k, r.id)
    }
  }
  const units = async (k: string, status = 'available') =>
    (await q<{ id: string; cost: string }>(`select id, cost from public.inv_units where card_id = $1 and status = $2 order by cost desc, ref`, [ids.get(k), status]))
  /** Runs an operation as `who` and dates everything it wrote to `daysAgo` at `hour`. */
  const at = async (daysAgo: number, hour: number, who: string, op: () => Promise<unknown>) => {
    const [{ t0 }] = await q<{ t0: string }>(`select clock_timestamp() as t0`)
    await setUser(who)
    await op()
    await setUser(null)
    let ts = `${spDate(daysAgo)}T${String(hour).padStart(2, '0')}:${String(10 + ((daysAgo * 7) % 49)).padStart(2, '0')}:00-03:00`
    // today's operations never land in the future
    if (Date.parse(ts) > Date.now() - 5 * 60_000) ts = new Date(Date.now() - (hour === 9 ? 50 : 20) * 60_000).toISOString()
    for (const t of ['audit_log', 'inv_cards', 'inv_units', 'inv_acquisitions', 'inv_trades', 'inv_sales', 'fin_expenses', 'fin_movements', 'inv_movements'])
      await q(`update public.${t} set created_at = $1 where created_at >= $2`, [ts, t0])
    await q(`update public.inv_units set status_changed_at = $1 where status_changed_at >= $2`, [ts, t0])
    await q(`update public.inv_cards set updated_at = $1 where updated_at >= $2`, [ts, t0])
    await q(`update public.inv_movements set occurred_on = $1 where created_at = $2 and kind in ('reserve','release','write_off','write_off_undo','correction')`, [spDate(daysAgo), ts])
    await remember()
  }
  const u = (condition: Cond, cost: number) => ({ condition, cost })
  const buy = (kind: 'purchase' | 'manual', daysAgo: number, description: string, items: [string, { condition: Cond; cost: number }[]][], expenses: { category: string; amount: number; description: string }[] = []) =>
    call<string>('inv_register_acquisition', { kind, occurred_on: spDate(daysAgo), description, items: items.map(([k, us]) => ({ ...card(k), units: us })), expenses })
  const sell = async (daysAgo: number, description: string, items: [string, number, number?][], expenses: { category: string; amount: number; description: string }[] = []) => {
    const chosen: { unit_id: string; price: number }[] = []
    for (const [k, price, pick] of items) {
      const list = await units(k)
      const unit = pick !== undefined ? list.find((x) => Number(x.cost) === pick) ?? list[0] : list[list.length - 1]
      chosen.push({ unit_id: unit.id, price })
      list.splice(list.indexOf(unit), 1)
    }
    return call<string>('inv_register_sale', { occurred_on: spDate(daysAgo), description, items: chosen, expenses })
  }
  const sellN = async (daysAgo: number, description: string, k: string, n: number, price: number, expenses: { category: string; amount: number; description: string }[] = []) => {
    const list = (await units(k)).slice(-n)
    return call<string>('inv_register_sale', { occurred_on: spDate(daysAgo), description, items: list.map((x) => ({ unit_id: x.id, price })), expenses })
  }
  const sealed = (k: string) => {
    if (ids.has(k)) return { card_id: ids.get(k) }
    const { image, ...base } = S[k]
    return { card: { kind: 'sealed', ...base, front_path: image ?? null, notes: 'Registro de demonstração.' } }
  }
  const buySealed = (kind: 'purchase' | 'manual', daysAgo: number, description: string, items: [string, number[]][]) =>
    call<string>('inv_register_acquisition', { kind, occurred_on: spDate(daysAgo), description, items: items.map(([k, costs]) => ({ ...sealed(k), units: costs.map((cost) => ({ cost })) })) })
  const listing = (k: string, condition: Cond | null, price: number, extra: { featured?: boolean; published?: boolean; description?: string } = {}) =>
    call<string>('mkt_save_listing', { card_id: ids.get(k), condition, price, published: true, ...extra })
  const expense = (daysAgo: number, category: string, amount: number, description: string) =>
    call<string>('fin_record_expense', { occurred_on: spDate(daysAgo), category, amount, description })

  // ---- the story ---------------------------------------------------------------
  // 1. The spreadsheet stock that already existed before the system
  await at(130, 10, hebert, () =>
    buy('manual', 130, 'Estoque que já estava na planilha', [
      ['umbreon', [u('NM', 1450)]],
      ['charizard', [u('NM', 180), u('NM', 165), u('NM', 175), u('NM', 170)]],
      ['lugia', [u('NM', 520)]],
      ['gengar', [u('SP', 610)]],
      ['pikachu', [u('NM', 6), u('NM', 6), u('NM', 6), u('NM', 6)]],
      ['mewtwo', [u('NM', 45), u('NM', 45)]],
      ['iono', [u('NM', 95)]],
      ['psyduck', [u('NM', 4), u('NM', 4), u('NM', 4)]],
      ['magikarp', [u('NM', 260)]],
      ['snorlax', [u('SP', 8), u('SP', 8)]],
    ]))
  await at(100, 16, fabricio, () => buy('purchase', 100, 'Compra no grupo de trocas', [['vulpix', [u('NM', 7), u('NM', 7), u('NM', 7)]]], [{ category: 'envio', amount: 15, description: 'Correios (PAC)' }]))
  await at(92, 19, hebert, () => sellN(92, 'Venda pelo WhatsApp', 'vulpix', 2, 18, [{ category: 'envio', amount: 12, description: 'Correios (carta registrada)' }]))
  await at(84, 11, ana, () => expense(84, 'envio', 22, 'Correios: envio de dois pedidos'))
  await at(68, 14, hebert, () => expense(68, 'produtos', 38, 'Plásticos protetores (sleeves)'))
  await at(75, 15, ana, () =>
    buy('purchase', 75, 'Lote 151 comprado de colecionador', [
      ['bulbasaur', [u('NM', 12), u('NM', 12), u('NM', 12), u('NM', 12), u('NM', 12)]],
      ['squirtle', [u('NM', 10), u('NM', 10), u('SP', 14)]],
    ], [{ category: 'envio', amount: 18, description: 'Frete do lote' }]))
  await at(62, 20, fabricio, () => buy('purchase', 62, 'Compra em evento de Curitiba', [['rayquaza', [u('NM', 1900)]], ['dragonite', [u('SP', 380)]]]))
  await at(55, 11, hebert, () => expense(55, 'produtos', 120, 'Sleeves e toploaders (pacote com 200)'))
  await at(50, 19, hebert, () => sell(50, 'Venda pelo grupo do WhatsApp', [['charizard', 260, 165]], [
    { category: 'outros', amount: 15.6, description: 'Taxa da maquininha' }, { category: 'envio', amount: 22, description: 'Envio PAC' }]))
  await at(46, 14, ana, () => sellN(46, 'Venda no evento', 'pikachu', 2, 18))
  await at(40, 16, ana, async () => {
    const given = [(await units('gengar'))[0].id, (await units('psyduck'))[0].id]
    return call('inv_register_trade', { occurred_on: spDate(40), description: 'Troca com colecionador no evento', given_unit_ids: given, cash_paid: 150, cash_received: 0,
      received: [{ ...card('mew'), condition: 'NM', assigned_value: 820 }, { ...card('eevee'), condition: 'NM', assigned_value: 60 }] })
  })
  await at(38, 10, fabricio, () => expense(38, 'produtos', 45, 'Caixas organizadoras'))
  await at(33, 21, fabricio, () => sell(33, 'Venda pelo Instagram', [['lugia', 690]], [{ category: 'outros', amount: 41.4, description: 'Taxa do link de pagamento' }]))
  await at(30, 13, hebert, () =>
    buy('purchase', 30, 'Reposição de singles', [['greninja', [u('NM', 340)]], ['charmander', [u('NM', 22), u('NM', 22)]], ['gardevoir', [u('NM', 35)]]]))
  await at(27, 18, ana, () => sellN(27, 'Venda no grupo', 'bulbasaur', 3, 20))
  await at(25, 9, hebert, () => expense(25, 'outros', 39.9, 'Mensalidade da loja online'))
  await at(21, 17, fabricio, () => sell(21, 'Venda abaixo do custo para gerar caixa', [['magikarp', 230]], [{ category: 'outros', amount: 13.8, description: 'Taxa da maquininha' }]))
  await at(18, 15, fabricio, async () => {
    const given = [(await units('dragonite'))[0].id]
    return call('inv_register_trade', { occurred_on: spDate(18), description: 'Troca + diferença recebida', given_unit_ids: given, cash_paid: 0, cash_received: 60,
      received: [{ ...card('sylveon'), condition: 'NM', assigned_value: 220 }, { ...card('ninetales'), condition: 'NM', assigned_value: 120 }] })
  })
  await at(14, 20, ana, () => sell(14, 'Venda pelo WhatsApp', [['mewtwo', 70], ['iono', 150]], [
    { category: 'outros', amount: 13.2, description: 'Taxa do Pix parcelado' }, { category: 'envio', amount: 18, description: 'Envio PAC' }]))
  await at(12, 11, ana, async () => {
    const [eevee] = await units('eevee')
    return q(`select public.inv_set_unit_status($1, 'reserved', 'Cliente vai buscar no próximo encontro')`, [eevee.id])
  })
  await at(12, 16, hebert, () => expense(12, 'envio', 32.5, 'Envio para cliente (Sedex)'))
  await at(10, 14, ana, () => buy('purchase', 10, 'Compra de carta de destaque', [['pikachuex', [u('NM', 1100)]]], [{ category: 'envio', amount: 25, description: 'Frete com seguro' }]))
  await at(8, 19, hebert, () => sell(8, 'Venda direta, retirada em mãos', [['umbreon', 1890]], [{ category: 'envio', amount: 35, description: 'Motoboy' }]))
  await at(6, 18, fabricio, () => sell(6, 'Venda com prejuízo (frete maior que a margem)', [['snorlax', 10]], [{ category: 'envio', amount: 12, description: 'Carta registrada' }]))
  await at(5, 10, hebert, async () => {
    const [p] = await units('psyduck')
    return q(`select public.inv_set_unit_status($1, 'written_off', 'Carta danificada por umidade')`, [p.id])
  })
  await at(4, 15, fabricio, () => expense(4, 'produtos', 64, 'Envelopes bolha e fita'))
  await at(3, 20, ana, () => sell(3, 'Venda no grupo', [['squirtle', 25, 14], ['charmander', 45]], [{ category: 'envio', amount: 15, description: 'Envio PAC' }]))
  await at(2, 12, hebert, async () => {
    const list = await units('charizard')
    return q(`select public.inv_set_unit_status($1, 'reserved', 'Reservado para cliente do Instagram')`, [list[0].id])
  })
  await at(1, 21, fabricio, () => sell(1, 'Venda pelo Instagram', [['greninja', 420]], [{ category: 'outros', amount: 25.2, description: 'Taxa do link de pagamento' }]))
  // ---- V8: sealed products, a mixed trade, quick entries and the marketplace --
  await at(24, 14, ana, () =>
    buySealed('purchase', 24, 'Compra na distribuidora', [
      ['etb', [260, 260, 250]],
      ['bbox', [780]],
      ['blister', [45, 45, 45]],
      ['booster', [22, 22, 22, 22, 22, 22, 22, 22]],
    ]))
  await at(16, 11, hebert, () => buySealed('manual', 16, 'Box que estava guardado na loja', [['box', [130]]]))
  await at(9, 17, fabricio, async () => {
    // card + cash for a sealed product and two boosters (the Gimmy receives R$ 40)
    const given = [(await units('charizard'))[0].id]
    return call('inv_register_trade', { occurred_on: spDate(9), description: 'Troca no evento: carta por selados + dinheiro', given_unit_ids: given, given_value: 280,
      cash_paid: 0, cash_received: 40, received: [{ ...sealed('mini'), qty: 1, assigned_value: 170 }, { ...sealed('booster'), qty: 2, assigned_value: 35 }] })
  })
  await at(7, 15, hebert, () => sellN(7, 'Venda de ETB pelo WhatsApp', 'etb', 1, 340, [{ category: 'envio', amount: 28, description: 'Envio PAC' }]))
  await at(1, 16, fabricio, () => buy('purchase', 1, 'Entrada rápida', [['mew', [u('NM', 640), u('SP', 520)]]]))
  // no physical photos are seeded: the demo has no real photos of these units
  await at(1, 19, ana, async () => {
    await listing('rayquaza', 'NM', 2490, { featured: true, description: 'Arte alternativa, carta conferida pela equipe.' })
    await listing('mew', 'NM', 990, { featured: true })
    await listing('pikachuex', 'NM', 1490, { featured: true, description: 'Special Illustration Rare de Surging Sparks.' })
    await listing('charizard', 'NM', 289)
    await listing('mewtwo', 'NM', 79)
    await listing('pikachu', 'NM', 15, { description: 'Preço por unidade.' })
    await listing('bulbasaur', 'NM', 22)
    await listing('squirtle', 'NM', 20)
    await listing('vulpix', 'NM', 18)
    await listing('charmander', 'NM', 45)
    await listing('sylveon', 'NM', 260)
    await listing('ninetales', 'NM', 140)
    await listing('gardevoir', 'NM', 60, { published: false })
    await listing('etb', null, 349, { featured: true })
    await listing('bbox', null, 1190)
    await listing('mini', null, 229)
    await listing('blister', null, 69)
    await listing('booster', null, 32, { description: 'Booster lacrado, em português.' })
  })
  await at(0, 9, ana, () => buy('purchase', 0, 'Reposição de Pikachu 151', [['pikachu', [u('NM', 5.5), u('NM', 5.5), u('NM', 5.5), u('NM', 5.5), u('NM', 5.5), u('NM', 5.5)]]]))
  await at(0, 10, hebert, () => sellN(0, 'Venda no balcão', 'bulbasaur', 1, 22))
  await setUser(null)
}
