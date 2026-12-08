// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { cart, itemDetails, phoneDisplay, WHATSAPP_URL, whatsappHref, whatsappMessage } from './store'
import type { PublicItem } from './types'

const item = (p: Partial<PublicItem>): PublicItem => ({
  id: 'a', kind: 'card', name: 'Charizard', pokemon: 'Charizard', collection: 'Obsidian Flames', card_number: '125/197', language: 'ING', language_note: '',
  condition: 'NM', category: null, price: 150, description: '', featured: false, image: null, image_source: null, availability: 'available', max_qty: 3, published_at: null, ...p,
})

describe('WhatsApp message', () => {
  it('follows the agreed layout: numbered items, name and price, details on the second line, total at the end', () => {
    const msg = whatsappMessage([
      { qty: 1, item: item({ name: 'Charmander', collection: '151', card_number: '004/165', language: 'JAP', price: 45 }) },
      { qty: 1, item: item({ id: 'b', name: 'Bulbasaur', collection: '151', card_number: '001/165', language: 'BR', price: 22 }) },
    ])
    expect(msg).toBe(['Olá! Tenho interesse nestes produtos:', '', '1. *Charmander* — R$ 45,00', '151 · 004/165 · JAP · NM', '2. *Bulbasaur* — R$ 22,00', '151 · 001/165 · PT · NM', '', '*Total: R$ 67,00*', 'Gostaria de combinar a compra!'].join('\n'))
    expect(msg).not.toMatch(/Near Mint|\(/)
    expect(msg).not.toContain(String.fromCharCode(160))
  })

  it('shows quantity only above one, adapts sealed products and leaves out missing fields and unavailable items', () => {
    const msg = whatsappMessage([
      { qty: 2, item: item({ name: 'Pikachu', collection: '151', card_number: '025/165', language: 'BR', condition: 'SP', price: 15 }) },
      { qty: 1, item: item({ id: 'c', kind: 'sealed', name: 'Elite Trainer Box', collection: 'Fábulas Nebulosas', card_number: '', category: 'etb', condition: null, language: 'BR', price: 349 }) },
      { qty: 1, item: item({ id: 'd', name: 'Promo', collection: '', card_number: '', language: 'BR', price: 10 }) },
      { qty: 1, item: item({ id: 'e', name: 'Esgotada', availability: 'unavailable' }) },
    ])
    expect(msg).toContain('1. *2x Pikachu* — 2 × R$ 15,00 = R$ 30,00\n151 · 025/165 · PT · SP')
    expect(msg).toContain('2. *Elite Trainer Box* — R$ 349,00\nFábulas Nebulosas · PT-BR')
    expect(msg).toContain('3. *Promo* — R$ 10,00\nPT · NM')
    expect(msg).not.toContain('Esgotada')
    expect(msg).toContain('*Total: R$ 389,00*')
    expect(itemDetails(item({ kind: 'sealed', collection: '', category: 'blister', condition: null, language: 'ING' }))).toBe('Blister · ING')
  })

  it('on the demo site the message starts with a test header, so it is never taken as a real order', () => {
    const msg = whatsappMessage([{ qty: 1, item: item({ name: 'Mew', price: 30 }) }], { demo: true })
    expect(msg.split('\n').slice(0, 3)).toEqual(['*[TESTE · site de demonstração]*', 'Produtos e preços fictícios. Esta mensagem não é um pedido real.', ''])
    expect(msg).toContain('*Total: R$ 30,00*')
    expect(whatsappMessage([{ qty: 1, item: item({ name: 'Mew', price: 30 }) }])).not.toContain('TESTE')
  })

  it('builds the wa.me link with the message encoded (line breaks included) and the configured number', () => {
    const href = whatsappHref('Olá!\n1. *Pikachu* & cia #1')
    expect(href.startsWith(`${WHATSAPP_URL}?text=`)).toBe(true)
    expect(WHATSAPP_URL).toBe('https://wa.me/5541991321991')
    expect(decodeURIComponent(href.split('?text=')[1])).toBe('Olá!\n1. *Pikachu* & cia #1')
    expect(href).toContain('%0A')
    expect(href).not.toMatch(/[ \n]/)
    expect(whatsappHref('x', { whatsapp: '5541999990000', instagram: '' })).toBe('https://wa.me/5541999990000?text=x')
    expect(phoneDisplay('5541991321991')).toBe('+55 41 99132-1991')
  })
})

describe('cart (local only)', () => {
  beforeEach(() => cart.clear())
  it('adds, merges and caps quantities at what is available', () => {
    cart.add(item({}), 2)
    cart.add(item({}), 5)
    expect(cart.lines()).toHaveLength(1)
    expect(cart.lines()[0].qty).toBe(3)
    cart.setQty('a', 0)
    expect(cart.lines()[0].qty).toBe(1)
    expect(JSON.parse(localStorage.getItem('gimmy-cart-v1')!)).toHaveLength(1)
  })
  it('refreshes snapshots with live data and removes lines', () => {
    cart.add(item({}), 1)
    cart.sync([item({ price: 140, availability: 'last' })])
    expect(cart.lines()[0].item).toMatchObject({ price: 140, availability: 'last' })
    cart.remove('a')
    expect(cart.lines()).toEqual([])
  })
})
