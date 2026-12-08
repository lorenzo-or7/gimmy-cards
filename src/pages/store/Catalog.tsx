/** Public catalog. Cards (/catalogo) and sealed products (/selados) share the page with their own filters. */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { Mascot } from '@/components/brand/Mascot'
import { Flag } from '@/components/cards/Flag'
import { Button, cx, ErrorState } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { store, type CatalogFilters } from '@/lib/api'
import { CONDITIONS, LANGUAGES, SEALED_CATEGORIES } from '@/lib/format'
import type { PublicItem } from '@/lib/types'
import { ItemCard, ItemGridSkeleton } from './StoreBits'

const PAGE = 24
const validPrice = (v: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(v) ? v : '')
const SORTS: { value: NonNullable<CatalogFilters['sort']>; label: string }[] = [
  { value: 'featured', label: 'Destaques primeiro' },
  { value: 'price_asc', label: 'Menor preço' },
  { value: 'price_desc', label: 'Maior preço' },
  { value: 'name', label: 'Nome (A–Z)' },
]

export default function Catalog({ kind }: { kind: 'card' | 'sealed' }) {
  const [params, setParams] = useSearchParams()
  const get = (k: string) => params.get(k) ?? ''
  const set = (patch: Record<string, string>) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      for (const [k, v] of Object.entries(patch)) {
        if (v) n.set(k, v)
        else n.delete(k)
      }
      return n
    }, { replace: true })
  const [search, setSearch] = useState(get('q'))
  const [sheet, setSheet] = useState(false)
  const [pages, setPages] = useState(1)
  useEffect(() => {
    const t = setTimeout(() => search !== get('q') && set({ q: search }), 350)
    return () => clearTimeout(t)
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSearch(params.get('q') ?? ''), [kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const filters: CatalogFilters = {
    kind,
    search: get('q'),
    pokemon: kind === 'card' ? get('pokemon') : '',
    collection: kind === 'card' ? get('colecao') : '',
    language: get('idioma'),
    condition: kind === 'card' ? get('condicao') : '',
    category: kind === 'sealed' ? get('categoria') : '',
    price_min: validPrice(get('preco_min')),
    price_max: validPrice(get('preco_max')),
    sort: (get('ordem') || 'featured') as CatalogFilters['sort'],
  }
  const key = JSON.stringify(filters)
  useEffect(() => setPages(1), [key])
  const q = useQuery(`catalog:${key}:${pages}`, () => store.catalog({ ...filters, limit: PAGE * pages, offset: 0 }), { live: { topic: 'any' } })
  const facets = useQuery('store:facets', store.facets)
  const [shown, setShown] = useState<PublicItem[]>([])
  useEffect(() => {
    if (q.data) setShown(q.data.items)
  }, [q.data])
  const filterKeys = kind === 'card' ? ['pokemon', 'colecao', 'idioma', 'condicao', 'preco_min', 'preco_max'] : ['categoria', 'idioma', 'preco_min', 'preco_max']
  const active = filterKeys.filter((k) => get(k)).length
  const title = kind === 'card' ? 'Cartas avulsas' : 'Produtos selados'
  useEffect(() => {
    document.title = `${title} · Gimmy Cards`
  }, [title])

  const clear = () => set(Object.fromEntries([...filterKeys, 'q'].map((k) => [k, ''])))

  const panel = (
    <FilterPanel kind={kind} get={get} set={set} facets={facets.data} />
  )

  return (
    <div className="shell pt-6 pb-6 lg:pt-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="t-eyebrow">Catálogo</p>
          <h1 className="mt-1 text-[clamp(2rem,calc(1.4rem+2vw),3rem)] leading-[1.05]">{title}</h1>
          <p className="mt-1.5 text-[15px] text-muted" aria-live="polite">
            {q.data ? `${q.data.total} ${q.data.total === 1 ? 'item disponível' : 'itens disponíveis'}` : 'Carregando…'}
          </p>
        </div>
      </header>

      <div className="sticky top-16 z-30 -mx-[var(--gutter)] mb-6 border-b border-line bg-bg/92 px-[var(--gutter)] py-3 backdrop-blur-md lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-subtle" />
            <label htmlFor="catalog-search" className="sr-only">Buscar no catálogo</label>
            <input
              id="catalog-search"
              type="search"
              enterKeyHint="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={kind === 'card' ? 'Pokémon, carta, coleção ou número' : 'Nome do produto ou coleção'}
              className="h-12 w-full rounded-full border border-line-strong bg-surface pr-4 pl-11 text-[16px] placeholder:text-subtle focus:border-accent focus:outline-none"
            />
          </div>
          <button type="button" onClick={() => setSheet(true)} aria-expanded={sheet} className="relative inline-flex h-12 shrink-0 items-center gap-2 rounded-full border border-line-strong px-4 text-[15px] font-semibold lg:hidden">
            <SlidersHorizontal aria-hidden className="size-4" /> <span className="max-[380px]:sr-only">Filtros</span>
            {active > 0 && <span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] text-accent-ink">{active}</span>}
          </button>
          <label className="hidden shrink-0 items-center gap-2 text-[14px] text-muted sm:flex">
            <span className="sr-only lg:not-sr-only">Ordenar</span>
            <select value={filters.sort} onChange={(e) => set({ ordem: e.target.value === 'featured' ? '' : e.target.value })} className="h-12 rounded-full border border-line-strong bg-surface px-4 text-[15px] text-ink">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
        </div>
        {kind === 'sealed' && (
          <div className="-mx-[var(--gutter)] mt-3 flex gap-2 overflow-x-auto px-[var(--gutter)] pb-1 [scrollbar-width:none] lg:hidden">
            <Chip on={!get('categoria')} onClick={() => set({ categoria: '' })}>Todos</Chip>
            {SEALED_CATEGORIES.map((c) => <Chip key={c.value} on={get('categoria') === c.value} onClick={() => set({ categoria: c.value })}>{c.short}</Chip>)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside aria-label="Filtros" className="hidden lg:block">
          <div className="sticky top-28 space-y-6">
            {panel}
            {active > 0 && <Button variant="ghost" size="sm" onClick={clear}><X className="size-4" /> Limpar filtros</Button>}
          </div>
        </aside>
        <div className="min-w-0">
          {q.error && !q.data ? (
            <ErrorState message="Não foi possível carregar o catálogo. Confira sua conexão e tente de novo." onRetry={q.reload} />
          ) : !q.data ? (
            <ItemGridSkeleton n={8} />
          ) : shown.length === 0 ? (
            <div className="rounded-[24px] border border-line p-10 text-center">
              <Mascot pose="confused" width={150} className="mx-auto" />
              <p className="mt-4 text-[18px] font-semibold">Nada encontrado com esses filtros.</p>
              <p className="mt-1 text-muted">Tente outro termo, ou pergunte pelo WhatsApp: o estoque muda rápido.</p>
              {(active > 0 || filters.search) && <Button variant="outline" className="mt-5" onClick={() => (setSearch(''), clear())}>Limpar busca e filtros</Button>}
            </div>
          ) : (
            <>
              <ul className={cx('grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 md:gap-x-5 lg:grid-cols-3 xl:grid-cols-4', q.loading && 'opacity-70 transition-opacity')}>
                {shown.map((it, i) => <li key={it.id}><ItemCard item={it} priority={i < 4} /></li>)}
              </ul>
              {q.data.total > shown.length && (
                <div className="mt-10 text-center">
                  <Button variant="outline" size="lg" loading={q.loading} onClick={() => setPages((p) => p + 1)}>Carregar mais</Button>
                  <p className="mt-2 text-[13px] text-subtle">Mostrando {shown.length} de {q.data.total}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <AnimatePresence>
        {sheet && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(false)} className="fixed inset-0 z-[60] bg-scrim lg:hidden" />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Filtros"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 420, damping: 40 }}
              onKeyDown={(e) => e.key === 'Escape' && setSheet(false)}
              className="safe-bottom fixed inset-x-0 bottom-0 z-[61] max-h-[85dvh] overflow-y-auto rounded-t-[28px] border-t border-line-strong bg-bg-elevated px-5 pt-4 lg:hidden"
            >
              <div className="mb-4 flex items-center justify-between">
                <p className="text-[18px] font-semibold">Filtros</p>
                <button type="button" autoFocus onClick={() => setSheet(false)} aria-label="Fechar filtros" className="grid size-11 place-items-center rounded-full hover:bg-surface-2"><X className="size-5" /></button>
              </div>
              <label className="mb-5 block text-[14px] font-medium sm:hidden">
                Ordenar por
                <select value={filters.sort} onChange={(e) => set({ ordem: e.target.value === 'featured' ? '' : e.target.value })} className="mt-1.5 h-12 w-full rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
                  {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              {panel}
              <div className="sticky bottom-0 -mx-5 mt-6 flex gap-2 border-t border-line bg-bg-elevated px-5 py-3">
                <Button variant="ghost" className="flex-1" disabled={!active} onClick={clear}>Limpar</Button>
                <Button className="flex-[2]" onClick={() => setSheet(false)}>Ver {q.data?.total ?? ''} {q.data?.total === 1 ? 'item' : 'itens'}</Button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick(): void; children: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cx('h-10 shrink-0 rounded-full border px-4 text-[14px] font-semibold whitespace-nowrap transition-colors', on ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong text-muted hover:text-ink')}>
      {children}
    </button>
  )
}

function FilterPanel({ kind, get, set, facets }: { kind: 'card' | 'sealed'; get(k: string): string; set(p: Record<string, string>): void; facets?: { pokemon: string[]; collections: string[]; languages: string[]; categories: string[] } }) {
  const langs = useMemo(() => LANGUAGES.filter((l) => !facets || facets.languages.includes(l.value)), [facets])
  return (
    <div className="space-y-6">
      {kind === 'sealed' && (
        <Group label="Categoria">
          <div className="flex flex-wrap gap-2">
            <Chip on={!get('categoria')} onClick={() => set({ categoria: '' })}>Todas</Chip>
            {SEALED_CATEGORIES.map((c) => <Chip key={c.value} on={get('categoria') === c.value} onClick={() => set({ categoria: get('categoria') === c.value ? '' : c.value })}>{c.label}</Chip>)}
          </div>
        </Group>
      )}
      {kind === 'card' && (
        <>
          <Group label="Pokémon">
            <select aria-label="Pokémon" value={get('pokemon')} onChange={(e) => set({ pokemon: e.target.value })} className="h-12 w-full rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
              <option value="">Todos</option>
              {facets?.pokemon.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Group>
          <Group label="Coleção">
            <select aria-label="Coleção" value={get('colecao')} onChange={(e) => set({ colecao: e.target.value })} className="h-12 w-full rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
              <option value="">Todas</option>
              {facets?.collections.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Group>
          <Group label="Condição">
            <div className="grid grid-cols-3 gap-2">
              {CONDITIONS.map((c) => (
                <button key={c.value} type="button" aria-pressed={get('condicao') === c.value} title={`${c.label}: ${c.hint}`} onClick={() => set({ condicao: get('condicao') === c.value ? '' : c.value })} className={cx('h-11 rounded-xl border text-[14px] font-semibold', get('condicao') === c.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
                  {c.value}
                </button>
              ))}
            </div>
          </Group>
        </>
      )}
      <Group label="Idioma">
        <div className="flex flex-wrap gap-2">
          {langs.map((l) => (
            <button key={l.value} type="button" aria-pressed={get('idioma') === l.value} onClick={() => set({ idioma: get('idioma') === l.value ? '' : l.value })} className={cx('inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-medium', get('idioma') === l.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
              <Flag lang={l.value} /> {l.name}
            </button>
          ))}
        </div>
      </Group>
      <Group label="Preço (R$)">
        <div className="flex items-center gap-2">
          <input aria-label="Preço mínimo" inputMode="decimal" placeholder="mín." value={get('preco_min')} onChange={(e) => set({ preco_min: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} className="h-12 w-full min-w-0 rounded-2xl border border-line-strong bg-surface px-3 text-[15px]" />
          <span className="text-subtle">a</span>
          <input aria-label="Preço máximo" inputMode="decimal" placeholder="máx." value={get('preco_max')} onChange={(e) => set({ preco_max: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') })} className="h-12 w-full min-w-0 rounded-2xl border border-line-strong bg-surface px-3 text-[15px]" />
        </div>
      </Group>
    </div>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-[13px] font-semibold tracking-[0.1em] text-subtle uppercase">{label}</legend>
      {children}
    </fieldset>
  )
}
