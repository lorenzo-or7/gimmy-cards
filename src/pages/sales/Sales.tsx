import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { CardImage } from '@/components/cards/CardVisuals'
import { PageTitle } from '@/components/layout/Panels'
import { PeriodFilter, usePeriod } from '@/components/layout/PeriodFilter'
import { Badge, ButtonLink, cx, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { day, money, refOf } from '@/lib/format'
import { round2 } from '@/lib/inventory'

export default function Sales() {
  const period = usePeriod('30d')
  const { from, to } = period.range
  const [search, setSearch] = useState('')
  const [showCancelled, setShowCancelled] = useState(false)
  const q = useQuery(`sales:${from}:${to}`, () => api.sales({ from, to }), { live: { topic: 'any' } })
  const list = useMemo(() => {
    const t = search.trim().toLowerCase()
    return (q.data ?? []).filter((s) => (showCancelled || s.status === 'confirmed') && (!t || s.cards.some((c) => c.toLowerCase().includes(t)) || s.description.toLowerCase().includes(t) || refOf('sale', s.ref).toLowerCase().includes(t)))
  }, [q.data, search, showCancelled])
  const ok = (q.data ?? []).filter((s) => s.status === 'confirmed')
  const totals = ok.reduce((a, s) => ({ gross: a.gross + s.gross, cost: a.cost + s.cost, exp: a.exp + s.expenses, profit: a.profit + s.profit, units: a.units + s.units }), { gross: 0, cost: 0, exp: 0, profit: 0, units: 0 })
  const cancelled = (q.data ?? []).length - ok.length

  return (
    <>
      <PageTitle title="Vendas" action={<ButtonLink to="/vendas/nova" icon={<Plus className="size-4" />}>Registrar venda</ButtonLink>}>
        Cada venda guarda o custo exato das unidades vendidas e as despesas ligadas a ela.
      </PageTitle>
      <PeriodFilter period={period} className="mb-5" />
      <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Receita bruta', money(totals.gross), `${ok.length} vendas · ${totals.units} cartas`],
          ['Custo das cartas', money(totals.cost), 'custo de aquisição'],
          ['Despesas das vendas', money(totals.exp), 'taxas, fretes…'],
          ['Lucro das vendas', money(round2(totals.profit)), totals.gross ? `margem ${Math.round((totals.profit / totals.gross) * 100)}%` : '—'],
        ].map(([l, v, h], i) => (
          <div key={l} className="rounded-[18px] border border-line bg-surface/85 p-4">
            <dt className="text-[13px] text-muted">{l}</dt>
            <dd className={cx('tabular mt-1 text-[1.3rem] font-bold', i === 3 && totals.profit < 0 && 'text-danger')}>{v}</dd>
            <dd className="text-[12.5px] text-subtle">{h}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-64">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
          <label htmlFor="busca-vendas" className="sr-only">Buscar venda</label>
          <input id="busca-vendas" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por carta, descrição ou V-0001" className="h-11 w-full rounded-2xl border border-line-strong bg-surface pr-4 pl-10 text-[15px] placeholder:text-subtle focus:border-accent focus:outline-none" />
        </div>
        {cancelled > 0 && (
          <label className="flex items-center gap-2 text-[14px] text-muted">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="size-4 accent-[var(--accent)]" /> Mostrar canceladas ({cancelled})
          </label>
        )}
      </div>
      {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
      {q.loading && !q.data ? (
        <Skeleton className="h-72" />
      ) : list.length === 0 ? (
        <EmptyState title="Nenhuma venda neste período" mascot="sleeping" action={<ButtonLink to="/vendas/nova">Registrar venda</ButtonLink>}>Mude o período ou registre uma nova venda.</EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-[20px] border border-line bg-surface/85 shadow-soft">
          {list.map((s) => (
            <li key={s.id} className="border-t border-line first:border-t-0">
              <Link to={`/vendas/${s.id}`} className={cx('grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-3 hover:bg-surface-2/60 sm:grid-cols-[auto_1fr_8rem_8rem_8rem]', s.status === 'cancelled' && 'opacity-60')}>
                <CardImage path={s.thumb} alt="" className="h-14 w-10 shrink-0 rounded-md" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.cards.join(', ')}</span>
                  <span className="block truncate text-[12.5px] text-subtle">
                    {refOf('sale', s.ref)} · {day(s.occurred_on)} · {s.units} {s.units === 1 ? 'carta' : 'cartas'} · {s.created_by_name}
                  </span>
                  {s.status === 'cancelled' && <Badge tone="danger" className="mt-1">Cancelada</Badge>}
                </span>
                <span className="tabular hidden text-right text-[14px] text-muted sm:block">custo {money(s.cost)}</span>
                <span className="tabular hidden text-right text-[14px] font-semibold sm:block">{money(s.gross)}</span>
                <span className="text-right">
                  <span className="tabular block text-[14px] font-semibold sm:hidden">{money(s.gross)}</span>
                  <span className={cx('tabular block text-[13.5px] font-semibold', s.profit < 0 ? 'text-danger' : 'text-success')}>{s.profit < 0 ? '' : '+'}{money(s.profit)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
