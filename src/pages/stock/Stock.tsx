import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LayoutGrid, List, PackagePlus, Plus, Search, ShoppingBag, SlidersHorizontal, Store, Zap, X } from 'lucide-react'
import { CardImage, ConditionTag, LanguageTag } from '@/components/cards/CardVisuals'
import { PageTitle } from '@/components/layout/Panels'
import { Button, ButtonLink, cx, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { catalogImage, CONDITIONS, day, int, LANGUAGES, money, SEALED_CATEGORIES, sealedLabel, UNIT_STATUS } from '@/lib/format'
import type { CardListItem } from '@/lib/types'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const PAGE = 24
const SORTS = [
  { value: 'recent', label: 'Entrada mais recente' },
  { value: 'name', label: 'Nome (A–Z)' },
  { value: 'cost_desc', label: 'Maior custo em estoque' },
  { value: 'cost_asc', label: 'Menor custo em estoque' },
  { value: 'qty_desc', label: 'Maior quantidade' },
]
const STATUSES = [
  { value: 'in_stock', label: 'Em estoque' },
  { value: 'available', label: UNIT_STATUS.available },
  { value: 'reserved', label: UNIT_STATUS.reserved },
  { value: 'sold', label: 'Vendidas' },
  { value: 'traded', label: UNIT_STATUS.traded },
  { value: 'written_off', label: 'Baixadas' },
  { value: 'all', label: 'Todas' },
]
const FILTER_KEYS = ['q', 'pokemon', 'colecao', 'condicao', 'idioma', 'status', 'custo_min', 'custo_max', 'de', 'ate', 'categoria', 'origem', 'anuncio'] as const
const KINDS = [
  { value: '', label: 'Tudo' },
  { value: 'card', label: 'Cartas' },
  { value: 'sealed', label: 'Selados' },
] as const

export default function Stock() {
  const [params, setParams] = useSearchParams()
  const get = (k: string) => params.get(k) ?? ''
  const set = (patch: Record<string, string>) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      for (const [k, v] of Object.entries(patch)) {
        if (v) n.set(k, v)
        else n.delete(k)
      }
      if (!('pagina' in patch)) n.delete('pagina')
      return n
    }, { replace: true })
  const [search, setSearch] = useState(get('q'))
  useEffect(() => {
    const t = setTimeout(() => search !== get('q') && set({ q: search }), 250)
    return () => clearTimeout(t)
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps

  const [view, setView] = useState<'table' | 'cards'>(() => {
    try {
      return (localStorage.getItem('gimmy-stock-view') as 'table' | 'cards') || 'table'
    } catch {
      return 'table'
    }
  })
  const pickView = (v: 'table' | 'cards') => {
    setView(v)
    try {
      localStorage.setItem('gimmy-stock-view', v)
    } catch {
      /* ignore */
    }
  }
  const [showFilters, setShowFilters] = useState(false)
  const page = Math.max(0, Number(get('pagina') || 1) - 1)
  const filters = {
    search: get('q'), pokemon: get('pokemon'), collection: get('colecao'), condition: get('condicao'), language: get('idioma'),
    status: get('status') || 'in_stock', cost_min: get('custo_min'), cost_max: get('custo_max'), acquired_from: get('de'), acquired_to: get('ate'),
    kind: get('tipo') as '' | 'card' | 'sealed', category: get('categoria') as '', origin: get('origem') as '', listed: get('anuncio') as '',
    sort: get('ordem') || 'recent', limit: PAGE, offset: page * PAGE,
  }
  const key = JSON.stringify(filters)
  const q = useQuery(`stock:${key}`, () => api.cards(filters), { live: { topic: 'any' } })
  const facets = useQuery('facets', api.facets)
  const active = FILTER_KEYS.filter((k) => k !== 'q' && get(k)).length
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / PAGE))
  const inStockView = filters.status === 'in_stock' || filters.status === 'available' || filters.status === 'reserved'

  return (
    <>
      <PageTitle
        title="Estoque"
        action={
          <>
            <ButtonLink to="/entrada-rapida" icon={<Zap className="size-4" />}>Entrada rápida</ButtonLink>
            <ButtonLink to="/estoque/selado/novo" variant="outline" icon={<PackagePlus className="size-4" />}>Produto selado</ButtonLink>
            <ButtonLink to="/estoque/nova" variant="outline" icon={<Plus className="size-4" />} className="hidden sm:inline-flex">Cadastro completo</ButtonLink>
          </>
        }
      >
        {q.data ? (
          <span className="tabular">
            {int(q.data.total)} {q.data.total === 1 ? 'item' : 'itens'} · {int(q.data.units)} {q.data.units === 1 ? 'unidade' : 'unidades'}
            {inStockView && <> · {money(q.data.cost_total)} investidos</>}
          </span>
        ) : (
          'Carregando estoque…'
        )}
      </PageTitle>

      <div role="radiogroup" aria-label="Tipo de item" className="mb-3 inline-flex rounded-2xl border border-line-strong p-[3px]">
        {KINDS.map((k) => (
          <button key={k.value} type="button" role="radio" aria-checked={filters.kind === k.value} onClick={() => set({ tipo: k.value, categoria: k.value === 'sealed' ? get('categoria') : '' })} className={cx('h-9 rounded-[12px] px-4 text-[14px] font-semibold', filters.kind === k.value ? 'bg-surface-2 text-ink' : 'text-subtle hover:text-ink')}>{k.label}</button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-64">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
          <label htmlFor="busca-estoque" className="sr-only">Buscar por nome, Pokémon, coleção ou número</label>
          <input
            id="busca-estoque"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, Pokémon, coleção ou número"
            className="h-11 w-full rounded-2xl border border-line-strong bg-surface pr-4 pl-10 text-[15px] placeholder:text-subtle focus:border-accent focus:ring-4 focus:ring-accent/20 focus:outline-none"
          />
        </div>
        <select aria-label="Situação" value={filters.status} onChange={(e) => set({ status: e.target.value === 'in_stock' ? '' : e.target.value })} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[14px]">
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select aria-label="Ordenar por" value={filters.sort} onChange={(e) => set({ ordem: e.target.value === 'recent' ? '' : e.target.value })} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[14px]">
          {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <Button variant="outline" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} className="h-11 rounded-2xl">
          <SlidersHorizontal className="size-4" /> Filtros{active > 0 && <span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] text-accent-ink">{active}</span>}
        </Button>
        <div role="radiogroup" aria-label="Visualização" className="hidden rounded-2xl border border-line-strong p-[3px] md:inline-flex">
          {([['table', List, 'Tabela'], ['cards', LayoutGrid, 'Cards']] as const).map(([v, I, l]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => pickView(v)} title={l} className={cx('grid h-9 w-10 place-items-center rounded-[12px]', view === v ? 'bg-surface-2 text-ink' : 'text-subtle hover:text-ink')}>
              <I aria-hidden className="size-4" /><span className="sr-only">{l}</span>
            </button>
          ))}
        </div>
      </div>

      {showFilters && (
        <div className="mb-5 grid gap-3 rounded-[20px] border border-line bg-surface/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <FilterSelect label="Pokémon" value={get('pokemon')} onChange={(v) => set({ pokemon: v })} options={(facets.data?.pokemon ?? []).map((p) => [p, p])} />
          <FilterSelect label="Coleção" value={get('colecao')} onChange={(v) => set({ colecao: v })} options={(facets.data?.collections ?? []).map((p) => [p, p])} />
          <FilterSelect label="Condição" value={get('condicao')} onChange={(v) => set({ condicao: v })} options={CONDITIONS.map((c) => [c.value, `${c.value} · ${c.label}`])} />
          <FilterSelect label="Categoria (selados)" value={get('categoria')} onChange={(v) => set({ categoria: v, tipo: v ? 'sealed' : get('tipo') })} options={SEALED_CATEGORIES.map((c) => [c.value, c.label])} />
          <FilterSelect label="Aquisição" value={get('origem')} onChange={(v) => set({ origem: v })} options={[['purchase', 'Compra'], ['trade', 'Troca'], ['manual', 'Estoque existente']]} />
          <FilterSelect label="Marketplace" value={get('anuncio')} onChange={(v) => set({ anuncio: v })} options={[['yes', 'Anunciados'], ['no', 'Não anunciados']]} />
          <FilterSelect label="Idioma" value={get('idioma')} onChange={(v) => set({ idioma: v })} options={LANGUAGES.map((l) => [l.value, l.name])} />
          <label className="text-[13px] font-medium">
            Custo unitário (R$)
            <span className="mt-1 flex gap-2">
              <input aria-label="Custo mínimo" inputMode="decimal" placeholder="mín." value={get('custo_min')} onChange={(e) => set({ custo_min: e.target.value.replace(',', '.') })} className="h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-[14px]" />
              <input aria-label="Custo máximo" inputMode="decimal" placeholder="máx." value={get('custo_max')} onChange={(e) => set({ custo_max: e.target.value.replace(',', '.') })} className="h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-[14px]" />
            </span>
          </label>
          <label className="text-[13px] font-medium sm:col-span-1 lg:col-span-2">
            Data de aquisição
            <span className="mt-1 flex items-center gap-2">
              <input aria-label="Adquirida a partir de" type="date" value={get('de')} onChange={(e) => set({ de: e.target.value })} className="h-10 w-full rounded-xl border border-line-strong bg-surface px-2 text-[14px]" />
              <span className="text-subtle">até</span>
              <input aria-label="Adquirida até" type="date" value={get('ate')} onChange={(e) => set({ ate: e.target.value })} className="h-10 w-full rounded-xl border border-line-strong bg-surface px-2 text-[14px]" />
            </span>
          </label>
          <div className="flex items-end">
            <Button variant="ghost" size="sm" disabled={!active} onClick={() => set(Object.fromEntries(FILTER_KEYS.filter((k) => k !== 'q').map((k) => [k, ''])))}>
              <X className="size-4" /> Limpar filtros
            </Button>
          </div>
        </div>
      )}

      {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
      {q.loading && !q.data ? (
        <div className="grid gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : q.data && q.data.items.length === 0 ? (
        <EmptyState
          title={active || filters.search || filters.kind ? 'Nada com esses filtros' : 'Nenhum item em estoque'}
          mascot={active || filters.search ? 'confused' : 'collector'}
          action={active || filters.search || filters.kind ? <Button variant="outline" onClick={() => { setSearch(''); set({ ...Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])), tipo: '' }) }}>Limpar busca e filtros</Button> : <ButtonLink to="/entrada-rapida">Cadastrar o primeiro item</ButtonLink>}
        >
          {active || filters.search || filters.kind ? 'Tente outro termo ou remova algum filtro.' : 'Use a entrada rápida para cadastrar a primeira carta.'}
        </EmptyState>
      ) : q.data ? (
        <>
          <div className={cx(view === 'table' ? 'md:hidden' : '')}><CardGrid items={q.data.items} /></div>
          {view === 'table' && <div className="hidden md:block"><StockTable items={q.data.items} inStock={inStockView} /></div>}
          {pages > 1 && (
            <nav aria-label="Paginação" className="mt-5 flex items-center justify-between gap-3 text-[14px] text-subtle">
              <span className="tabular">Página {page + 1} de {pages}</span>
              <div className="flex gap-1.5">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => set({ pagina: String(page) })} aria-label="Página anterior"><ChevronLeft className="size-4" /> Anterior</Button>
                <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => set({ pagina: String(page + 2) })} aria-label="Próxima página">Próxima <ChevronRight className="size-4" /></Button>
              </div>
            </nav>
          )}
        </>
      ) : null}
    </>
  )
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange(v: string): void; options: [string, string][] }) {
  return (
    <label className="text-[13px] font-medium">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-line-strong bg-surface px-3 text-[14px] font-normal">
        <option value="">Todos</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

const costRange = (c: CardListItem) => (c.cost_min === c.cost_max ? money(c.cost_min) : `${money(c.cost_min)} – ${money(c.cost_max)}`)
const qtyText = (c: CardListItem, inStock: boolean) =>
  inStock ? `${c.available}${c.reserved ? ` + ${c.reserved} res.` : ''}` : String(c.qty)

function StockTable({ items, inStock }: { items: CardListItem[]; inStock: boolean }) {
  return (
    <div className="overflow-hidden rounded-[20px] border border-line bg-surface/85 shadow-soft">
      <table className="w-full text-[14px]">
        <caption className="sr-only">Cartas no estoque</caption>
        <thead className="border-b border-line text-left text-[12.5px] text-subtle">
          <tr>
            <th scope="col" className="py-3 pl-4 font-medium">Item</th>
            <th scope="col" className="px-3 py-3 font-medium">Idioma</th>
            <th scope="col" className="px-3 py-3 font-medium">Condição</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">{inStock ? 'Disponíveis' : 'Unidades'}</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Custo unitário</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Custo total</th>
            <th scope="col" className="hidden px-3 py-3 font-medium xl:table-cell">Última entrada</th>
            <th scope="col" className="py-3 pr-4"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id} className="group border-t border-line first:border-t-0 hover:bg-surface-2/50">
              <td className="py-2.5 pl-4">
                <Link to={`/estoque/${c.id}`} className="flex items-center gap-3 focus-visible:outline-none">
                  <CardImage path={catalogImage(c)} alt="" fit={c.kind === 'sealed' ? 'contain' : 'cover'} className="h-14 w-10 shrink-0 rounded-md" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold group-hover:text-accent-text">{c.name}</span>
                    <span className="block truncate text-[12.5px] text-subtle">{c.kind === 'sealed' ? sealedLabel(c.sealed_category) : [c.collection, c.card_number].filter(Boolean).join(' · ') || 'Sem coleção'}</span>
                  </span>
                  {c.listed > 0 && <Store aria-label="Anunciado no marketplace" className="size-4 shrink-0 text-accent-text" />}
                </Link>
              </td>
              <td className="px-3"><LanguageTag value={c.language} note={c.language_note} /></td>
              <td className="px-3"><span className="flex flex-wrap gap-1">{c.kind === 'sealed' ? <ConditionTag value={null} /> : c.conditions.map((k) => <ConditionTag key={k} value={k} />)}</span></td>
              <td className="tabular px-3 text-right font-semibold">{qtyText(c, inStock)}</td>
              <td className="tabular px-3 text-right text-muted">{costRange(c)}</td>
              <td className="tabular px-3 text-right font-medium">{money(c.cost_total)}</td>
              <td className="tabular hidden px-3 text-muted xl:table-cell">{day(c.last_acquired_on)}</td>
              <td className="py-2.5 pr-4 text-right">
                {c.available + c.reserved > 0 && (
                  <Link to={`/vendas/nova?carta=${c.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-line-strong px-2.5 text-[13px] font-semibold hover:border-accent hover:text-accent-text">
                    <ShoppingBag aria-hidden className="size-3.5" /> Vender
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CardGrid({ items }: { items: CardListItem[] }) {
  const sorted = useMemo(() => items, [items])
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {sorted.map((c) => (
        <li key={c.id}>
          <Link to={`/estoque/${c.id}`} className="group block h-full rounded-[18px] border border-line bg-surface/85 p-2.5 shadow-soft transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-accent/50">
            <div className="relative">
              <CardImage path={catalogImage(c)} alt={c.name} fit={c.kind === 'sealed' ? 'contain' : 'cover'} className="aspect-[5/7] w-full rounded-[12px]" />
              {c.listed > 0 && <span className="absolute top-2 left-2 grid size-6 place-items-center rounded-full bg-accent text-accent-ink" title="Anunciado no marketplace"><Store aria-hidden className="size-3.5" /><span className="sr-only">Anunciado</span></span>}
              <span className="tabular absolute top-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[12px] font-semibold text-white">× {c.available + c.reserved || c.qty}</span>
            </div>
            <p className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold">{c.name}</p>
            <p className="mt-0.5 truncate text-[12px] text-subtle">{c.kind === 'sealed' ? sealedLabel(c.sealed_category) : c.collection || 'Sem coleção'}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="flex gap-1"><LanguageTag value={c.language} note={c.language_note} />{c.kind === 'sealed' ? null : c.conditions.slice(0, 1).map((k) => <ConditionTag key={k} value={k} />)}</span>
              <span className="tabular text-[13px] font-semibold">{money(c.cost_total)}</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
