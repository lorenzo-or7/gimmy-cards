/**
 * TCGdex client (https://tcgdex.dev). Free public API, no key.
 *
 * Verified against the live API on 25/11/2026:
 *  - `pt` holds the physical TCG cards printed in Portuguese; `pt-br` only
 *    has TCG Pocket (digital) cards, so it is NOT used here.
 *  - Pocket sets (serie `tcgp`) also appear in `en` and `ja`; they are
 *    filtered out (they are not physical cards).
 *  - `localId=` is a "contains" filter ("4" matches 14, 040, 24a...) and
 *    `eq:` does not work for localId, so number matches are confirmed here.
 *  - Some cards (many Japanese and Portuguese) have no `image`.
 *
 * Results are cached in memory and sessionStorage; requests time out after
 * 8 s and can be cancelled with an AbortSignal.
 */
import type { CardLanguage } from './types'

export type TcgLang = 'pt' | 'en' | 'ja'
export const TCG_LANGS: { value: TcgLang; label: string; short: string; card: CardLanguage }[] = [
  { value: 'pt', label: 'Português', short: 'PT', card: 'BR' },
  { value: 'en', label: 'Inglês', short: 'EN', card: 'ING' },
  { value: 'ja', label: 'Japonês', short: 'JP', card: 'JAP' },
]
export const tcgLangMeta = (l: TcgLang) => TCG_LANGS.find((x) => x.value === l)!

const BASE = 'https://api.tcgdex.net/v2'
export const TCG_ASSETS = 'https://assets.tcgdex.net/'
const TIMEOUT_MS = 8000
const MAX_RESULTS = 40

export interface TcgSet {
  id: string
  name: string
  official: number | null
  total: number | null
}
export interface TcgCard {
  /** TCGdex id, e.g. "sv03.5-151" */
  id: string
  localId: string
  name: string
  /** image base URL without quality/extension, or null when TCGdex has none */
  image: string | null
  lang: TcgLang
  set: TcgSet | null
  /** "151/165" when the set size is known */
  number: string
  category?: string
  rarity?: string
}
export interface TcgSearch {
  cards: TcgCard[]
  /** how many matched before the list was trimmed */
  total: number
  query: ParsedQuery
}

export type ParsedQuery =
  | { kind: 'id'; id: string }
  | { kind: 'number'; number: string; setSize: number | null; name: string }
  | { kind: 'name'; name: string }

export class TcgError extends Error {
  code: 'offline' | 'timeout' | 'server' | 'aborted'
  constructor(code: TcgError['code'], message: string) {
    super(message)
    this.code = code
  }
}

/** Image URL for a quality. TCGdex serves webp at 245px (low) and 600px (high). */
export const tcgImage = (base: string | null | undefined, quality: 'low' | 'high' = 'low') =>
  base && base.startsWith(TCG_ASSETS) ? `${base}/${quality}.webp` : null

const trimZeros = (s: string) => s.replace(/^0+(?=\w)/, '').toLowerCase()

/**
 * Reads what the admin typed:
 *  "sv03.5-151" / "swsh3-136"  → full TCGdex id
 *  "151/165", "025/165 pikachu" → number + set size (+ name)
 *  "136", "pikachu 25", "SVP 085" → number (+ name)
 *  "charizard"                   → name
 */
export function parseQuery(raw: string): ParsedQuery | null {
  const q = raw.trim().replace(/\s+/g, ' ')
  if (q.length < 2 && !/^\d$/.test(q)) return null
  const slash = q.match(/(?:^|\s)#?([a-z]{0,4}\d{1,4}[a-z]?)\s*\/\s*([a-z]{0,4}\d{1,4})(?:\s|$)/i)
  if (slash) {
    const rest = q.replace(slash[0], ' ').trim()
    const size = Number(slash[2].replace(/\D/g, ''))
    return { kind: 'number', number: slash[1], setSize: Number.isFinite(size) && size > 0 ? size : null, name: rest }
  }
  if (/^[a-z][a-z0-9.]*\d[a-z0-9.]*-[a-z]{0,4}\d{1,4}[a-z]?$/i.test(q) || /^[a-z0-9.]+-[a-z0-9]+-\d+$/i.test(q)) return { kind: 'id', id: q }
  const num = q.match(/(?:^|\s)#?(\d{1,4}[a-z]?)(?:\s|$)/i)
  if (num) {
    const rest = q.replace(num[0], ' ').trim()
    return { kind: 'number', number: num[1], setSize: null, name: rest }
  }
  return { kind: 'name', name: q }
}

// ---------------------------------------------------------------------
// fetch with timeout, cache and cancellation
// ---------------------------------------------------------------------
const memory = new Map<string, unknown>()
const SS_PREFIX = 'tcgdex:'

function cacheGet<T>(url: string): T | undefined {
  if (memory.has(url)) return memory.get(url) as T
  try {
    const s = sessionStorage.getItem(SS_PREFIX + url)
    if (s) {
      const v = JSON.parse(s) as T
      memory.set(url, v)
      return v
    }
  } catch {
    /* storage unavailable */
  }
  return undefined
}
function cacheSet(url: string, v: unknown, persist: boolean) {
  memory.set(url, v)
  if (!persist) return
  try {
    sessionStorage.setItem(SS_PREFIX + url, JSON.stringify(v))
  } catch {
    /* quota or blocked: memory cache is enough */
  }
}

async function get<T>(path: string, signal?: AbortSignal, persist = true): Promise<T> {
  const url = BASE + path
  const hit = cacheGet<T>(url)
  if (hit !== undefined) return hit
  if (signal?.aborted) throw new TcgError('aborted', 'Busca cancelada.')
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TcgError('offline', 'Sem conexão com a internet.')
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort('timeout'), TIMEOUT_MS)
  const onAbort = () => ctl.abort('aborted')
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } })
    if (res.status === 404) {
      cacheSet(url, null, persist)
      return null as T
    }
    if (!res.ok) throw new TcgError('server', `A TCGdex respondeu com erro (${res.status}).`)
    const data = (await res.json()) as T
    cacheSet(url, data, persist)
    return data
  } catch (e) {
    if (e instanceof TcgError) throw e
    if (signal?.aborted) throw new TcgError('aborted', 'Busca cancelada.')
    if (ctl.signal.aborted) throw new TcgError('timeout', 'A TCGdex demorou demais para responder.')
    throw new TcgError('offline', 'Não foi possível falar com a TCGdex. Confira a internet.')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

interface RawBrief {
  id: string
  localId: string
  name: string
  image?: string
}
interface RawSet {
  id: string
  name: string
  cardCount?: { official?: number; total?: number }
}
interface RawCard extends RawBrief {
  category?: string
  rarity?: string
  set?: RawSet
}

/** All sets of a language (cached for the session), Pocket sets excluded. */
async function sets(lang: TcgLang, signal?: AbortSignal): Promise<Map<string, TcgSet>> {
  const [all, pocket] = await Promise.all([
    get<RawSet[] | null>(`/${lang}/sets`, signal),
    get<{ sets?: { id: string }[] } | null>(`/${lang}/series/tcgp`, signal).catch(() => null),
  ])
  const skip = new Set((pocket?.sets ?? []).map((s) => s.id))
  const m = new Map<string, TcgSet>()
  for (const s of all ?? []) {
    if (skip.has(s.id)) continue
    m.set(s.id, { id: s.id, name: s.name, official: s.cardCount?.official ?? null, total: s.cardCount?.total ?? null })
  }
  return m
}

const setIdOf = (c: RawBrief) => (c.id.endsWith('-' + c.localId) ? c.id.slice(0, c.id.length - c.localId.length - 1) : c.id.replace(/-[^-]+$/, ''))
const isAsset = (u?: string) => !!u && u.startsWith(TCG_ASSETS) && /^[A-Za-z0-9._/:-]+$/.test(u)

function toCard(c: RawBrief | RawCard, lang: TcgLang, set: TcgSet | null): TcgCard {
  const official = set?.official
  return {
    id: c.id,
    localId: c.localId,
    name: c.name,
    image: isAsset(c.image) ? c.image! : null,
    lang,
    set,
    number: official ? `${c.localId}/${String(official).padStart(Math.min(3, c.localId.length), '0')}` : c.localId,
    category: 'category' in c ? c.category : undefined,
    rarity: 'rarity' in c ? c.rarity : undefined,
  }
}

const enc = encodeURIComponent

/** Searches one language. Never picks a result on its own: callers show the list. */
export async function searchCards(raw: string, lang: TcgLang, signal?: AbortSignal): Promise<TcgSearch> {
  const query = parseQuery(raw)
  if (!query) return { cards: [], total: 0, query: { kind: 'name', name: raw } }
  const setMap = await sets(lang, signal)

  if (query.kind === 'id') {
    const c = await get<RawCard | null>(`/${lang}/cards/${enc(query.id)}`, signal)
    if (!c || (c.set && !setMap.has(c.set.id))) return { cards: [], total: 0, query }
    const s = c.set ? setMap.get(c.set.id) ?? { id: c.set.id, name: c.set.name, official: c.set.cardCount?.official ?? null, total: c.set.cardCount?.total ?? null } : null
    return { cards: [toCard(c, lang, s)], total: 1, query }
  }

  let list: RawBrief[]
  if (query.kind === 'number') {
    const wanted = trimZeros(query.number)
    if (query.setSize) {
      // "025/165": only sets of that size, then their card lists (usually 1–3 sets)
      const candidates = [...setMap.values()].filter((s) => s.official === query.setSize).slice(0, 6)
      const full = await Promise.all(candidates.map((s) => get<{ cards?: RawBrief[] } | null>(`/${lang}/sets/${enc(s.id)}`, signal)))
      list = full.flatMap((s, i) => (s?.cards ?? []).map((c) => ({ ...c, id: c.id ?? `${candidates[i].id}-${c.localId}` })))
    } else if (query.name) {
      list = (await get<RawBrief[] | null>(`/${lang}/cards?name=${enc(query.name)}`, signal)) ?? []
    } else {
      // number only: large "contains" result, kept in memory only
      list = (await get<RawBrief[] | null>(`/${lang}/cards?localId=${enc(query.number)}`, signal, false)) ?? []
    }
    list = list.filter((c) => trimZeros(c.localId) === wanted)
    if (query.name) list = list.filter((c) => c.name.toLowerCase().includes(query.name.toLowerCase()))
  } else {
    list = (await get<RawBrief[] | null>(`/${lang}/cards?name=${enc(query.name)}`, signal)) ?? []
  }

  const seen = new Set<string>()
  const cards: TcgCard[] = []
  for (const c of list) {
    if (seen.has(c.id)) continue // duplicates from overlapping requests
    seen.add(c.id)
    const sid = setIdOf(c)
    const s = setMap.get(sid)
    if (!s) continue // Pocket or unknown set
    cards.push(toCard(c, lang, s))
  }
  // newest sets first is not knowable from the brief; keep API order but
  // put cards with images first so the list is easier to scan
  cards.sort((a, b) => Number(!!b.image) - Number(!!a.image))
  return { cards: cards.slice(0, MAX_RESULTS), total: cards.length, query }
}

/** Full card (rarity, category) — used to confirm the chosen result. */
export async function getCard(id: string, lang: TcgLang, signal?: AbortSignal): Promise<TcgCard | null> {
  const [c, setMap] = await Promise.all([get<RawCard | null>(`/${lang}/cards/${enc(id)}`, signal), sets(lang, signal)])
  if (!c) return null
  const s = c.set ? setMap.get(c.set.id) ?? { id: c.set.id, name: c.set.name, official: c.set.cardCount?.official ?? null, total: c.set.cardCount?.total ?? null } : null
  return toCard(c, lang, s)
}

const SUFFIX = /\s+(ex|EX|GX|V|VMAX|VSTAR|V-UNION|LV\.X|δ|BREAK|Prime|LEGEND|Star|☆|◇|TAG TEAM)$/
/** Pokémon name from a card name ("Charizard ex" → "Charizard"); empty for trainers/energies. */
export function pokemonOf(c: Pick<TcgCard, 'name' | 'category'>) {
  if (c.category && !/^pok[eé]mon$/i.test(c.category)) return ''
  let n = c.name.trim()
  for (let i = 0; i < 3 && SUFFIX.test(n); i++) n = n.replace(SUFFIX, '')
  return n.replace(/^(Dark|Light|Shining|Radiant|Alolan|Galarian|Hisuian|Paldean)\s+/i, (m) => m).trim()
}

/** Snapshot stored with the card: what was used at registration, and when. */
export function snapshotOf(c: TcgCard) {
  return { id: c.id, localId: c.localId, name: c.name, lang: c.lang, image: c.image, set: c.set, category: c.category ?? null, rarity: c.rarity ?? null, source: 'tcgdex.net', fetched_at: new Date().toISOString() }
}
