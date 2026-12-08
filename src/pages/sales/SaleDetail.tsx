import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Undo2 } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, ConditionTag } from '@/components/cards/CardVisuals'
import { KeyValue, Row } from '@/components/layout/Bits'
import { Panel } from '@/components/layout/Panels'
import { Badge, Button, ButtonLink, ConfirmDialog, cx, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { dateTime, day, expenseLabel, money, refOf } from '@/lib/format'

export default function SaleDetail() {
  const { id = '' } = useParams()
  const toast = useToast()
  const q = useQuery(`sale:${id}`, () => api.sale(id), { live: { topic: 'any' } })
  const [cancel, setCancel] = useState(false)
  const [busy, setBusy] = useState(false)
  const s = q.data
  if (q.loading && !s) return <Skeleton className="h-96" />
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />
  if (!s) return <EmptyState title="Venda não encontrada" mascot="confused" action={<ButtonLink to="/vendas">Voltar às vendas</ButtonLink>} />

  const doCancel = async (reason: string) => {
    setBusy(true)
    try {
      await api.cancelSale(s.id, reason)
      toast({ kind: 'success', title: 'Venda cancelada', body: 'As cartas voltaram ao estoque e o valor foi estornado.' })
      setCancel(false)
      q.reload()
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Link to="/vendas" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-muted hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> Vendas
      </Link>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="t-eyebrow">Venda {refOf('sale', s.ref)}</p>
          <h1 className="mt-1 text-[clamp(1.7rem,calc(1.2rem+1.4vw),2.3rem)] leading-tight font-bold">{s.cards.join(', ')}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-muted">
            {s.status === 'cancelled' ? <Badge tone="danger">Cancelada</Badge> : <Badge tone="success">Confirmada</Badge>}
            <span>{day(s.occurred_on)}</span>
          </div>
        </div>
        {s.status === 'confirmed' && <Button variant="outline" onClick={() => setCancel(true)}><Undo2 className="size-4" /> Cancelar venda</Button>}
      </header>
      {s.status === 'cancelled' && (
        <p className="mb-5 rounded-2xl bg-danger-soft p-4 text-[14px] text-danger">
          Cancelada por {s.cancelled_by_name} em {dateTime(s.cancelled_at)}. Motivo: {s.cancel_reason}. As unidades voltaram ao estoque e os valores foram estornados na data da venda.
        </p>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Panel title="Cartas">
            <ul className="-mx-2 divide-y divide-line">
              {s.items?.map((i) => (
                <li key={i.unit_id} className="flex items-center gap-3 px-2 py-3">
                  <CardImage path={i.front_path} alt="" className="h-14 w-10 shrink-0 rounded-md" />
                  <Link to={`/estoque/${i.card_id}`} className="min-w-0 flex-1 hover:text-accent-text">
                    <span className="block truncate font-semibold">{i.name}</span>
                    <span className="flex items-center gap-2 text-[12.5px] text-subtle">{refOf('unit', i.unit_ref)} <ConditionTag value={i.condition} /> {i.collection}</span>
                  </Link>
                  <span className="tabular text-right text-[14px]">
                    <span className="block font-semibold">{money(i.price)}</span>
                    <span className="block text-[12.5px] text-subtle">custo {money(i.cost)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          {!!s.expense_items?.length && (
            <Panel title="Despesas da venda">
              <ul className="space-y-2 text-[14px]">
                {s.expense_items.map((e) => (
                  <li key={e.id} className={cx('flex justify-between gap-3', e.status === 'cancelled' && 'text-subtle line-through')}>
                    <span>{expenseLabel(e.category)}{e.description && <span className="text-subtle"> · {e.description}</span>}</span>
                    <span className="tabular">{money(e.amount)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <aside className="space-y-5">
          <section className="rounded-[22px] border border-line-strong bg-bg-elevated p-5 shadow-pop">
            <h2 className="text-[16px] font-semibold">Resultado</h2>
            <dl className="mt-2 text-[14px]">
              <Row label="Valor bruto" value={money(s.gross)} />
              <Row sign="−" label="Custo das cartas vendidas" value={money(s.cost)} />
              <Row sign="−" label="Despesas da venda" value={money(s.expenses)} />
              <Row strong label={s.profit < 0 ? 'Prejuízo' : 'Lucro'} value={money(s.profit)} tone={s.profit < 0 ? 'danger' : 'success'} />
            </dl>
          </section>
          <dl className="grid gap-4 rounded-[22px] border border-line bg-surface/85 p-5">
            <KeyValue label="Registrada por">{s.created_by_name}<span className="block text-[12.5px] font-normal text-subtle">{dateTime(s.created_at)}</span></KeyValue>
            {s.description && <KeyValue label="Descrição">{s.description}</KeyValue>}
          </dl>
        </aside>
      </div>
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        onConfirm={doCancel}
        title={`Cancelar a venda ${refOf('sale', s.ref)}?`}
        description="As cartas voltam ao estoque e a receita, o custo e as despesas desta venda são estornados. A venda continua no histórico como cancelada."
        confirmLabel="Cancelar venda"
        tone="danger"
        loading={busy}
        requireReason
      />
    </>
  )
}
