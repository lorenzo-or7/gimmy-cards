/**
 * Marketplace: official contacts, raffles and the interest cart.
 * The cart lives only in this browser (localStorage). Adding items never
 * reserves stock, registers a sale or promises availability: the team
 * confirms everything on WhatsApp and registers the real sale later.
 */
import { useSyncExternalStore } from 'react'
import type { PublicItem } from './types'
import { money, sealedLabel } from './format'
import { asset } from './paths'

/** Defaults; the live values come from the store settings (editable in Configurações). */
export const WHATSAPP_NUMBER = '5541991321991'
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`
export const INSTAGRAM_URL = 'https://www.instagram.com/gimmycards/'

export interface Contact {
  whatsapp: string
  instagram: string
}
export const DEFAULT_CONTACT: Contact = { whatsapp: WHATSAPP_NUMBER, instagram: INSTAGRAM_URL }
export const waUrl = (c: Contact = DEFAULT_CONTACT) => `https://wa.me/${c.whatsapp}`
/** "+55 41 99132-1991" from "5541991321991" (other formats are shown as digits). */
export function phoneDisplay(digits: string) {
  const m = digits.match(/^55(\d{2})(\d{4,5})(\d{4})$/)
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : `+${digits}`
}
export const instagramHandle = (url: string) => '@' + url.replace(/^https:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '')
/** Community group (from the owner, kept from V5): raffles are tied to its member count. */
export const WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/Dp4ytYmoLYB9TMrAKZRm6q'

/**
 * Official raffle milestones (members of the WhatsApp group) and prizes.
 * 100 and 250 were completed (confirmed by the team on 26/11/2026); the others keep their state.
 * There is no reliable member count, date or winner in the system, so none is shown.
 */
export const RAFFLES = [
  { members: 100, prize: 'Triple 30 anos', language: 'PT-BR', image: asset('/sorteios/100-triple-30-anos-ptbr.webp'), done: true },
  { members: 250, prize: 'Box Pôster 30 anos', language: 'PT-BR', image: asset('/sorteios/250-box-poster-30-anos-ptbr.webp'), done: true },
  { members: 500, prize: 'ETB 30 anos', language: 'PT-BR', image: asset('/sorteios/500-etb-30-anos-ptbr.webp'), done: false },
  { members: 750, prize: 'Box Binder 30 anos', language: 'Inglês', image: asset('/sorteios/750-box-binder-30-anos-ingles.webp'), done: false },
  { members: 1000, prize: 'ETB 30 anos', language: 'Inglês', image: asset('/sorteios/1000-etb-30-anos-ingles.webp'), done: false },
] as const

// ---------------------------------------------------------------------
// Cart (local only)
// ---------------------------------------------------------------------
export interface CartLine {
  id: string
  qty: number
  /** snapshot shown while the live data loads; always re-validated */
  item: PublicItem
  added_at: string
}

const KEY = 'gimmy-cart-v1'
const MAX_LINES = 30
const subs = new Set<() => void>()
let cache: CartLine[] | null = null

function read(): CartLine[] {
  if (cache) return cache
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartLine[]
    cache = Array.isArray(raw) ? raw.filter((l) => l && typeof l.id === 'string' && Number.isInteger(l.qty) && l.qty > 0 && l.item).slice(0, MAX_LINES) : []
  } catch {
    cache = []
  }
  return cache
}
function write(lines: CartLine[]) {
  cache = lines
  try {
    localStorage.setItem(KEY, JSON.stringify(lines))
  } catch {
    /* private mode: the cart still works for this visit */
  }
  subs.forEach((f) => f())
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      cache = null
      subs.forEach((f) => f())
    }
  })
}

export const cart = {
  lines: read,
  add(item: PublicItem, qty = 1) {
    const lines = read()
    const cur = lines.find((l) => l.id === item.id)
    const max = Math.max(1, item.max_qty)
    if (cur) return write(lines.map((l) => (l.id === item.id ? { ...l, item, qty: Math.min(max, l.qty + qty) } : l)))
    if (lines.length >= MAX_LINES) return
    write([...lines, { id: item.id, qty: Math.min(max, Math.max(1, qty)), item, added_at: new Date().toISOString() }])
  },
  setQty(id: string, qty: number) {
    write(read().map((l) => (l.id === id ? { ...l, qty: Math.max(1, Math.min(99, Math.round(qty))) } : l)))
  },
  /** refresh snapshots with live data (price/availability) */
  sync(items: PublicItem[]) {
    const byId = new Map(items.map((i) => [i.id, i]))
    write(read().map((l) => (byId.has(l.id) ? { ...l, item: byId.get(l.id)! } : l)))
  },
  remove(id: string) {
    write(read().filter((l) => l.id !== id))
  },
  clear() {
    write([])
  },
  subscribe(f: () => void) {
    subs.add(f)
    return () => void subs.delete(f)
  },
}

export function useCart() {
  const lines = useSyncExternalStore(cart.subscribe, cart.lines, () => [] as CartLine[])
  const count = lines.reduce((a, l) => a + l.qty, 0)
  return { lines, count }
}

/** Short language code for messages: PT for cards, PT-BR for sealed products (as the team writes it). */
const LANG_SHORT: Record<string, string> = { BR: 'PT', ING: 'ING', JAP: 'JAP', CNH: 'CNH' }
const langShort = (i: Pick<PublicItem, 'kind' | 'language' | 'language_note'>) =>
  i.language === 'OUTRO' ? i.language_note || '' : i.kind === 'sealed' && i.language === 'BR' ? 'PT-BR' : LANG_SHORT[i.language] ?? i.language

/** Second line of an item: only fields that exist, condition as its acronym. */
export function itemDetails(i: Pick<PublicItem, 'kind' | 'collection' | 'card_number' | 'language' | 'language_note' | 'condition' | 'category'>) {
  if (i.kind === 'sealed') return [i.collection || sealedLabel(i.category), langShort(i)].filter(Boolean).join(' · ')
  return [i.collection, i.card_number, langShort(i), i.condition ?? ''].filter(Boolean).join(' · ')
}

/**
 * WhatsApp message built from the real cart lines (estimated prices only).
 * WhatsApp formatting: *bold*. Unavailable items are left out.
 *
 *   Olá! Tenho interesse nestes produtos:
 *
 *   1. *Charmander* — R$ 45,00
 *   151 · 004/165 · JAP · NM
 *   ...
 *   *Total: R$ 67,00*
 *   Gostaria de combinar a compra!
 */
/**
 * First lines of messages sent from the evaluation (demo) site: the WhatsApp
 * number is the store's real one, so a test can never be taken as a real order.
 */
export const DEMO_WHATSAPP_HEADER = ['*[TESTE · site de demonstração]*', 'Produtos e preços fictícios. Esta mensagem não é um pedido real.', '']

export function whatsappMessage(lines: { qty: number; item: PublicItem }[], opts: { demo?: boolean } = {}) {
  const ok = lines.filter((l) => l.item.availability !== 'unavailable')
  const rows = ok.flatMap((l, n) => {
    const price = l.qty > 1 ? `${l.qty} × ${money(l.item.price)} = ${money(l.qty * l.item.price)}` : money(l.item.price)
    const head = `${n + 1}. *${l.qty > 1 ? `${l.qty}x ` : ''}${l.item.name}* — ${price}`
    const details = itemDetails(l.item)
    return details ? [head, details] : [head]
  })
  const total = ok.reduce((a, l) => a + l.qty * l.item.price, 0)
  return [...(opts.demo ? DEMO_WHATSAPP_HEADER : []), 'Olá! Tenho interesse nestes produtos:', '', ...rows, '', `*Total: ${money(total)}*`, 'Gostaria de combinar a compra!'].join('\n').replace(/\u00a0/g, ' ')
}

export const whatsappHref = (text: string, c: Contact = DEFAULT_CONTACT) => `${waUrl(c)}?text=${encodeURIComponent(text)}`
