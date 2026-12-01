import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, ShoppingCart } from 'lucide-react'
import { FilterTabs, PageTitle } from '@/components/layout/Panels'
import { PeriodFilter, usePeriod } from '@/components/layout/PeriodFilter'
import { Badge, ButtonLink, cx, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { ACQ_LABEL, day, money, refOf } from '@/lib/format'

type Tab = 'all' | 'purchase' | 'trade' | 'entry'

export default function Acquisitions() {
  const period = usePeriod('30d')
  const { from, to } = period.range
  const [tab, setTab] = useState<Tab>('all')
  const q = useQuery(`acq:${from}:${to}`, () => api.acquisitions({ from, to }), { live: { topic: 'any' } })
  const all = q.data ?? []
  const match = (t: string) => (tab === 'all' ? true : tab === 'entry' ? t === 'manual' || t === 'import' : t === tab)
  const list = useMemo(() => all.filter((a) => match(a.type)), [all, tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = all.filter((a) => a.status === 'confirmed')
  const count = (t: Tab) => all.filter((a) => (t === 'all' ? true : t === 'entry' ? a.type === 'manual' || a.type === 'import' : a.type === t)).length

  return (
    <>
      <PageTitle
        title="Aquisições e trocas"
        action={
          <>
            <ButtonLink to="/aquisicoes/troca" variant="outline" icon={<ArrowLeftRight className="size-4" />}>Registrar troca</ButtonLink>
            <ButtonLink to="/aquisicoes/compra" icon={<ShoppingCart className="size-4" />}>Registrar compra</ButtonLink>
          </>
        }
      >
        Tudo o que entrou no estoque: compras, trocas e itens que vocês já tinham.
      </PageTitle>
      <PeriodFilter period={period} className="mb-5" />
      <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Pago em compras', money(ok.filter((a) => a.type === 'purchase').reduce((s, a) => s + a.total_paid, 0))],
          ['Trocas', String(ok.filter((a) => a.type === 'trade').length)],
          ['Unidades que entraram', String(ok.reduce((s, a) => s + a.units_in, 0))],
          ['Unidades entregues em troca', String(ok.reduce((s, a) => s + a.units_out, 0))],
        ].map(([l, v]) => (
          <div key={l} className="rounded-[18px] border border-line bg-surface/85 p-4">
            <dt className="text-[13px] text-muted">{l}</dt>
            <dd className="tabular mt-1 text-[1.3rem] font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <FilterTabs value={tab} onChange={setTab} options={[
        { value: 'all', label: 'Todas', count: count('all') },
        { value: 'purchase', label: 'Compras', count: count('purchase') },
        { value: 'trade', label: 'Trocas', count: count('trade') },
        { value: 'entry', label: 'Estoque existente', count: count('entry') },
      ]} />
      {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
      {q.loading && !q.data ? (
        <Skeleton className="h-72" />
      ) : list.length === 0 ? (
        <EmptyState title="Nada neste período" mascot="sleeping">Mude o período ou registre uma compra ou troca.</EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-[20px] border border-line bg-surface/85 shadow-soft">
          {list.map((a) => (
            <li key={a.id} className="border-t border-line first:border-t-0">
              <Link to={`/aquisicoes/${a.id}`} className={cx('flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-2/60', a.status === 'cancelled' && 'opacity-60')}>
                <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', a.type === 'trade' ? 'bg-mint-soft text-ink' : 'bg-accent-soft text-accent-text')}>
                  {a.type === 'trade' ? <ArrowLeftRight aria-hidden className="size-4" /> : <ShoppingCart aria-hidden className="size-4" />}
                </span>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block truncate font-semibold">{a.cards.join(', ') || a.description || ACQ_LABEL[a.type]}</span>
                  <span className="block truncate text-[12.5px] text-subtle">
                    {refOf(a.type, a.ref)} · {ACQ_LABEL[a.type]} · {day(a.occurred_on)} · {a.created_by_name}
                  </span>
                </span>
                {a.status === 'cancelled' && <Badge tone="danger">Cancelada</Badge>}
                <span className="tabular text-right text-[13.5px]">
                  {a.type === 'trade' ? (
                    <>
                      <span className="block font-semibold">{a.units_out} → {a.units_in} {a.units_in === 1 ? 'item' : 'itens'}</span>
                      <span className="block text-subtle">{a.cash_out ? `pagou ${money(a.cash_out)}` : a.cash_in ? `recebeu ${money(a.cash_in)}` : 'sem dinheiro'}</span>
                    </>
                  ) : (
                    <>
                      <span className="block font-semibold">{a.type === 'purchase' ? money(a.total_paid) : money(a.cost_in)}</span>
                      <span className="block text-subtle">{a.units_in} {a.units_in === 1 ? 'unidade' : 'unidades'}{a.type !== 'purchase' && ' · sem caixa'}</span>
                    </>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
