// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseQuery, pokemonOf, searchCards, TcgError, tcgImage } from './tcgdex'

describe('parseQuery', () => {
  it('reads ids, numbers with set size, numbers with names and plain names', () => {
    expect(parseQuery('sv03.5-151')).toEqual({ kind: 'id', id: 'sv03.5-151' })
    expect(parseQuery('swsh3-136')).toEqual({ kind: 'id', id: 'swsh3-136' })
    expect(parseQuery('025/165')).toEqual({ kind: 'number', number: '025', setSize: 165, name: '' })
    expect(parseQuery('Pikachu 25/102')).toEqual({ kind: 'number', number: '25', setSize: 102, name: 'Pikachu' })
    expect(parseQuery('pikachu 25')).toEqual({ kind: 'number', number: '25', setSize: null, name: 'pikachu' })
    expect(parseQuery('136')).toEqual({ kind: 'number', number: '136', setSize: null, name: '' })
    expect(parseQuery('TG05/TG30')).toMatchObject({ kind: 'number', number: 'TG05', setSize: 30 })
    expect(parseQuery('charizard')).toEqual({ kind: 'name', name: 'charizard' })
    expect(parseQuery(' ')).toBeNull()
  })
})

describe('helpers', () => {
  it('builds image URLs only for TCGdex assets', () => {
    expect(tcgImage('https://assets.tcgdex.net/en/sv/sv03.5/151')).toBe('https://assets.tcgdex.net/en/sv/sv03.5/151/low.webp')
    expect(tcgImage('https://evil.example/x')).toBeNull()
    expect(tcgImage(null)).toBeNull()
  })
  it('derives the Pokémon from the card name and leaves trainers empty', () => {
    expect(pokemonOf({ name: 'Charizard ex', category: 'Pokemon' })).toBe('Charizard')
    expect(pokemonOf({ name: 'Umbreon VMAX' })).toBe('Umbreon')
    expect(pokemonOf({ name: 'Iono', category: 'Trainer' })).toBe('')
  })
})

describe('searchCards (mocked API)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    sessionStorage?.clear?.()
  })
  const sets = [
    { id: 'base1', name: 'Base Set', cardCount: { official: 102, total: 102 } },
    { id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } },
    { id: 'A1', name: 'Genetic Apex', cardCount: { official: 226, total: 286 } },
  ]
  const reply = (routes: Record<string, unknown>) =>
    vi.fn(async (url: string) => {
      const path = url.replace('https://api.tcgdex.net/v2', '')
      const key = Object.keys(routes).find((k) => path === k)
      if (!key) return new Response('not found', { status: 404 })
      return new Response(JSON.stringify(routes[key]), { status: 200 })
    })

  it('number search keeps exact matches only, drops Pocket sets and duplicates, never picks one alone', async () => {
    vi.stubGlobal('fetch', reply({
      '/en/sets': sets,
      '/en/series/tcgp': { sets: [{ id: 'A1' }] },
      '/en/cards?localId=4': [
        { id: 'base1-4', localId: '4', name: 'Charizard', image: 'https://assets.tcgdex.net/en/base/base1/4' },
        { id: 'sv03.5-004', localId: '004', name: 'Charmander' },
        { id: 'sv03.5-004', localId: '004', name: 'Charmander' },
        { id: 'sv03.5-014', localId: '014', name: 'Beedrill' },
        { id: 'A1-004', localId: '004', name: 'Venusaur ex', image: 'https://assets.tcgdex.net/en/tcgp/A1/004' },
      ],
    }))
    const r = await searchCards('4', 'en')
    expect(r.cards.map((c) => c.id)).toEqual(['base1-4', 'sv03.5-004'])
    expect(r.cards[1].image).toBeNull() // missing image is kept as null, not invented
    expect(r.cards[0].number).toBe('4/102')
    expect(r.cards[1].set?.name).toBe('151')
  })

  it('reports timeouts and network failures as errors the screen can explain', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }))
    await expect(searchCards('mew', 'ja')).rejects.toBeInstanceOf(TcgError)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })))
    await expect(searchCards('mew', 'pt')).rejects.toMatchObject({ code: 'server' })
  })

  it('cancels old requests', async () => {
    vi.stubGlobal('fetch', vi.fn((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))))
    const ctl = new AbortController()
    const p = searchCards('lugia', 'en', ctl.signal)
    ctl.abort()
    await expect(p).rejects.toMatchObject({ code: 'aborted' })
  })

  it('unknown id returns an empty list (manual registration is offered)', async () => {
    vi.stubGlobal('fetch', reply({ '/pt/sets': sets, '/pt/series/tcgp': { sets: [] } }))
    const r = await searchCards('promo-xyz-999', 'pt')
    expect(r.cards).toEqual([])
  })
})
