import { beforeAll, describe, expect, it } from 'vitest'
import { createDb, expectError, key, type Db } from './harness'

let db: Db
let hebert: string
let card: string
let units: { id: string; condition: string }[]
let listing: string
const PHOTO = 'data:image/webp;base64,AAAA'

beforeAll(async () => {
  db = await createDb()
  hebert = await db.createUser('Hebert', 'admin')
  await db.as(hebert)
  const acq = await db.rpc<string>('inv_register_acquisition', [{
    kind: 'purchase', client_key: key(),
    items: [{ card: { name: 'Pikachu', collection: '151', card_number: '025/165', language: 'BR' }, units: [{ condition: 'NM', cost: 6 }, { condition: 'NM', cost: 6 }, { condition: 'SP', cost: 4 }] }],
  }])
  units = (await db.query<{ id: string; condition: string; card_id: string }>(`select id, condition, card_id from public.inv_units where acquisition_id = $1 order by ref`, [acq])).rows
  card = (await db.one<{ card_id: string }>(`select card_id from public.inv_units where id = $1`, [units[0].id])).card_id
}, 60_000)

describe('V9 listing photos (one specific unit)', () => {
  it('only a unit of the same item and condition can lend its photos; paths must be public images', async () => {
    await db.as(hebert)
    listing = await db.rpc<string>('mkt_save_listing', [{ card_id: card, condition: 'NM', price: 15 }])
    await expectError(db.rpc('mkt_save_listing', [{ id: listing, price: 15, photo_unit_id: units[2].id, photo_front: PHOTO }]), 'INVALID_UNIT') // SP unit on the NM listing
    await expectError(db.rpc('mkt_save_listing', [{ id: listing, price: 15, photo_unit_id: units[0].id, photo_front: 'https://evil.example/x.jpg' }]), 'INVALID_IMAGE')
    await expectError(db.rpc('mkt_save_listing', [{ id: listing, price: 15, photo_unit_id: units[0].id }]), 'INVALID_IMAGE')
    await db.rpc('mkt_save_listing', [{ id: listing, price: 15, photo_unit_id: units[0].id, photo_front: PHOTO, photo_back: PHOTO }])
    await db.as(null)
    const item = await db.rpc<{ photos: { front: string; back: string } | null }>('mkt_item', [listing])
    expect(item.photos).toEqual({ front: PHOTO, back: PHOTO })
  })

  it('when the photographed unit is sold, its photos are no longer shown for the remaining unit', async () => {
    await db.as(hebert)
    await db.rpc('inv_register_sale', [{ client_key: key(), items: [{ unit_id: units[0].id, price: 15 }] }])
    await db.as(null)
    const item = await db.rpc<{ photos: unknown; availability: string }>('mkt_item', [listing])
    expect(item.availability).toBe('last') // the other NM unit is still there
    expect(item.photos).toBeNull()
  })

  it('clearing the unit removes the photos', async () => {
    await db.as(hebert)
    await db.rpc('mkt_save_listing', [{ id: listing, price: 15, photo_unit_id: units[1].id, photo_front: PHOTO }])
    await db.rpc('mkt_save_listing', [{ id: listing, price: 15, photo_unit_id: '' }])
    const row = await db.one<{ photo_unit_id: string | null; photo_front: string | null }>(`select photo_unit_id, photo_front from public.mkt_listings where id = $1`, [listing])
    expect(row).toEqual({ photo_unit_id: null, photo_front: null })
  })

  it('static catalog images of the site are public; private storage paths are not', async () => {
    await db.as(hebert)
    await db.rpc('inv_update_card', [card, { front_path: '/produtos/blister-triplo-151.webp' }])
    await db.as(null)
    expect((await db.rpc<{ image: string }>('mkt_item', [listing])).image).toBe('/produtos/blister-triplo-151.webp')
    await db.as(hebert)
    await db.rpc('inv_update_card', [card, { front_path: 'folder/private.webp' }])
    await db.as(null)
    expect((await db.rpc<{ image: string | null }>('mkt_item', [listing])).image).toBeNull()
  })
})

describe('V9 store contacts', () => {
  it('visitors read the contacts; only the team edits them, with validation and audit', async () => {
    await db.as(null)
    expect(await db.rpc('mkt_contact', [])).toEqual({ whatsapp: '5541991321991', instagram: 'https://www.instagram.com/gimmycards/' })
    await expectError(db.rpc('mkt_update_contact', [{ whatsapp: '5541999990000' }]), 'AUTH_REQUIRED')
    await db.as(hebert)
    await expectError(db.rpc('mkt_update_contact', [{ whatsapp: '123' }]), 'INVALID_PHONE')
    await expectError(db.rpc('mkt_update_contact', [{ instagram: 'https://evil.example/' }]), 'INVALID_URL')
    await db.rpc('mkt_update_contact', [{ whatsapp: '+55 (41) 99132-1991' }])
    expect((await db.rpc<{ whatsapp: string }>('mkt_contact', [])).whatsapp).toBe('5541991321991')
    expect((await db.one<{ n: number }>(`select count(*)::int n from public.audit_log where action = 'settings.contact'`)).n).toBe(1)
    await db.query('set role anon')
    try {
      await expectError(db.query(`select * from public.mkt_settings`), 'permission denied')
      await expectError(db.query(`select public.mkt_update_contact('{}'::jsonb)`), 'permission denied')
    } finally {
      await db.query('reset role')
    }
  })
})
