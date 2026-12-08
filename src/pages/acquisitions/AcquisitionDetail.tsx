import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowLeftRight, Undo2 } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, ConditionTag } from '@/components/cards/CardVisuals'
import { KeyValue, Row } from '@/components/layout/Bits'
import { Panel } from '@/components/layout/Panels'
import { Badge, Button, ButtonLink, ConfirmDialog, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { ACQ_LABEL, catalogImage, dateTime, day, expenseLabel, money, refOf, UNIT_STATUS, UNIT_STATUS_TONE } from '@/lib/format'
import type { Unit } from '@/lib/types'

export default function AcquisitionDetail() {
  const { id = '' } = useParams()
  const toast = useToast()
  const q = useQuery(`acqd:${id}`, () => api.acquisition(id), { live: { topic: 'any' } })
  const [cancel, setCancel] = useState(false)
  const [busy, setBusy] = useState(false)
  const a = q.data
  if (q.loading && !a) return <Skeleton className="h-96" />
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />
  if (!a) return <EmptyState title="Registro não encontrado" mascot="confused" action={<ButtonLink to="/aquisicoes">Voltar</ButtonLink>} />
  const trade = a.type === 'trade'
  const canCancel = !trade && a.status === 'confirmed' && a.received.every((u) => u.status === 'available' || u.status === 'reserved')

  const doCancel = async (reason: string) => {
    setBusy(true)
    try {
      await api.cancelAcquisition(a.id, reason)
      toast({ kind: 'success', title: 'Entrada cancelada', body: 'As unidades saíram do estoque e os valores foram estornados.' })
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
      <Link to="/aquisicoes" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-muted hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> Aquisições e trocas
      </Link>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="t-eyebrow">{ACQ_LABEL[a.type]} {refOf(a.type, a.ref)}</p>
          <h1 className="mt-1 text-[clamp(1.7rem,calc(1.2rem+1.4vw),2.3rem)] leading-tight font-bold">{a.description || ACQ_LABEL[a.type]}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-muted">
            {a.status === 'cancelled' ? <Badge tone="danger">Cancelada</Badge> : <Badge tone="success">Confirmada</Badge>}
            <span>{day(a.occurred_on)} · {a.created_by_name}</span>
          </div>
        </div>
        {canCancel && <Button variant="outline" onClick={() => setCancel(true)}><Undo2 className="size-4" /> Cancelar entrada</Button>}
      </header>
      {a.status === 'cancelled' && (
        <p className="mb-5 rounded-2xl bg-danger-soft p-4 text-[14px] text-danger">Cancelada por {a.cancelled_by_name}. Motivo: {a.cancel_reason}.</p>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {trade && (
            <Panel title="Cartas entregues">
              <UnitRows units={a.given} costLabel="custo contábil" />
            </Panel>
          )}
          <Panel title={trade ? 'Cartas recebidas' : 'Cartas que entraram'}>
            <UnitRows units={a.received} costLabel={trade ? 'custo atribuído' : 'custo'} showValue={trade} />
          </Panel>
          {a.expense_items.length > 0 && (
            <Panel title="Despesas ligadas">
              <ul className="space-y-2 text-[14px]">
                {a.expense_items.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3"><span>{expenseLabel(e.category)}{e.description && <span className="text-subtle"> · {e.description}</span>}</span><span className="tabular">{money(e.amount)}</span></li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <aside className="space-y-5">
          <section className="rounded-[22px] border border-line-strong bg-bg-elevated p-5 shadow-pop">
            <h2 className="flex items-center gap-2 text-[16px] font-semibold">{trade && <ArrowLeftRight aria-hidden className="size-4 text-accent-text" />}Valores</h2>
            <dl className="mt-2 text-[14px]">
              {trade ? (
                <>
                  <Row label="Custo das cartas entregues" value={money(a.given_cost)} />
                  <Row sign="+" label="Dinheiro pago" value={money(a.cash_paid)} />
                  <Row sign="−" label="Dinheiro recebido" value={money(a.cash_received)} />
                  <Row strong label="Custo das cartas recebidas" value={money(a.cost_basis)} />
                  <Row label="Valor atribuído (estimativa)" value={money(a.received_value)} sub="não conta como lucro" />
                  {!!a.realized_gain && <Row label="Ganho realizado" value={money(a.realized_gain)} tone="success" />}
                </>
              ) : (
                <>
                  <Row label="Unidades" value={a.received.length} />
                  <Row label="Custo em estoque" value={money(a.received.reduce((s, u) => s + u.cost, 0))} />
                  <Row strong label="Saída de caixa" value={money(a.total_paid)} sub={a.type === 'purchase' ? undefined : 'estoque existente, sem caixa'} />
                </>
              )}
            </dl>
          </section>
          <dl className="grid gap-4 rounded-[22px] border border-line bg-surface/85 p-5">
            <KeyValue label="Registrada por">{a.created_by_name}<span className="block text-[12.5px] font-normal text-subtle">{dateTime(a.created_at)}</span></KeyValue>
            <KeyValue label="Código">{refOf(a.type, a.ref)}</KeyValue>
          </dl>
        </aside>
      </div>
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        onConfirm={doCancel}
        title={`Cancelar ${refOf(a.type, a.ref)}?`}
        description="Use quando a entrada foi lançada por engano. As unidades saem do estoque e o valor pago é estornado. O registro continua no histórico."
        confirmLabel="Cancelar entrada"
        tone="danger"
        loading={busy}
        requireReason
      />
    </>
  )
}

function UnitRows({ units, costLabel, showValue }: { units: Unit[]; costLabel: string; showValue?: boolean }) {
  return (
    <ul className="-mx-2 divide-y divide-line">
      {units.map((u) => (
        <li key={u.id} className="flex flex-wrap items-center gap-3 px-2 py-3">
          <CardImage path={catalogImage(u.card) ?? u.front_path} alt="" className="h-14 w-10 shrink-0 rounded-md" />
          <Link to={`/estoque/${u.card_id}`} className="min-w-0 flex-1 basis-40 hover:text-accent-text">
            <span className="block truncate font-semibold">{u.card?.name}</span>
            <span className="flex items-center gap-2 text-[12.5px] text-subtle">{refOf('unit', u.ref)} <ConditionTag value={u.condition} /> {u.card?.collection}</span>
          </Link>
          <Badge tone={UNIT_STATUS_TONE[u.status]}>{UNIT_STATUS[u.status]}</Badge>
          <span className="tabular w-32 text-right text-[14px]">
            <span className="block font-semibold">{money(u.book_cost ?? u.cost)}</span>
            <span className="block text-[12px] text-subtle">{showValue && u.assigned_value !== null ? `valor ${money(u.assigned_value)}` : costLabel}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
