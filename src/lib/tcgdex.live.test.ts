/**
 * Real calls to api.tcgdex.net. Skipped by default (the suite must not depend
 * on the network); run with:  TCGDEX_LIVE=1 npx vitest run src/lib/tcgdex.live.test.ts
 */
import { describe, expect, it } from 'vitest'
import { getCard, searchCards } from './tcgdex'

describe.skipIf(!process.env.TCGDEX_LIVE)('TCGdex live API', () => {
  it('full id finds exactly one card with image (en)', async () => {
    const r = await searchCards('sv03.5-151', 'en')
    expect(r.cards).toHaveLength(1)
    expect(r.cards[0]).toMatchObject({ name: 'Mew ex', number: '151/165' })
    expect(r.cards[0].image).toMatch(/^https:\/\/assets\.tcgdex\.net\//)
  }, 30_000)

  it('number + set size is ambiguous across languages but exact inside one (pt)', async () => {
    const r = await searchCards('006/165', 'pt')
    expect(r.cards.length).toBeGreaterThan(0)
    expect(r.cards.every((c) => c.localId.replace(/^0+/, '') === '6' && c.set?.official === 165)).toBe(true)
  }, 30_000)

  it('number alone returns several sets (no automatic choice)', async () => {
    const r = await searchCards('4', 'en')
    expect(r.cards.length).toBeGreaterThan(5)
    expect(new Set(r.cards.map((c) => c.set?.id)).size).toBe(r.cards.length)
  }, 60_000)

  it('Japanese results may come without image', async () => {
    const r = await searchCards('ピカチュウ', 'ja')
    expect(r.cards.length).toBeGreaterThan(0)
    expect(r.cards.some((c) => c.image === null)).toBe(true)
  }, 30_000)

  it('unknown code returns nothing; full card adds rarity/category', async () => {
    expect((await searchCards('promo-gimmy-999', 'en')).cards).toEqual([])
    const c = await getCard('swsh3-136', 'en')
    expect(c?.category).toBe('Pokemon')
  }, 30_000)
})
