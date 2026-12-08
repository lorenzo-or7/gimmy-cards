import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Info, Plus, ShoppingCart, Undo2 } from 'lucide-react'
import { useToast } from '@/app/providers'
import { BarList } from '@/components/charts/Charts'
import { DateField, MoneyInput, moneyOf, useClientKey } from '@/components/forms/OpForms'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { PeriodFilter, usePeriod } from '@/components/layout/PeriodFilter'
import { Badge, Button, ButtonLink, ConfirmDialog, cx, EmptyState, ErrorState, Field, Input, Modal, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { ACQ_LABEL, CARD_PURCHASES_LABEL, day, EXPENSE_CATEGORIES, expenseLabel, money, refOf } from '@/lib/format'
import { todaySP } from '@/lib/inventory'
import type { Expense, ExpenseCategory } from '@/lib/types'

export default function Expenses() {
  const [params, setParams] = useSearchParams()
  const period = usePeriod('30d')
  const { from, to } = period.range
  const [category, setCategory] = useState('')
  const [showCancelled, setShowCancelled] = useState(false)
  const q = useQuery(`exp:${from}:${to}`, () => api.expenses({ from, to }), { live: { topic: 'any' } })
  const [adding, setAdding] = useState(params.get('nova') === '1')
  const [cancelling, setCancelling] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  useEffect(() => {
    if (params.get('nova') === '1') setAdding(true)
  }, [params])
  const close = () => {
    setAdding(false)
    if (params.get('nova'))
      setParams((p) => {
        p.delete('nova')
        return p
      }, { replace: true })
  }
  const items = (q.data?.items ?? []).filter((e) => (!category || e.category === category) && (showCancelled || e.status === 'active'))
  const byCat = q.data?.by_category ?? {}
  const cards = q.data?.card_purchases ?? 0
  const expensesTotal = Object.values(byCat).reduce((a, b) => a + (b ?? 0), 0)

  const doCancel = async (reason: string) => {
    setBusy(true)
    try {
      await api.cancelExpense(cancelling!.id, reason)
      toast({ kind: 'success', title: 'Despesa cancelada', body: 'O valor foi estornado. O registro continua no histórico.' })
      setCancelling(null)
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle title="Despesas" action={<Button onClick={() => setAdding(true)}><Plus className="size-4" /> Lançar despesa</Button>}>
        Envios, compra de produtos e outros gastos. A compra de cartas é registrada em <Link to="/aquisicoes" className="font-medium text-accent-text hover:underline">Aquisições</Link> e entra aqui só no resumo.
      </PageTitle>
      <PeriodFilter period={period} className="mb-5" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <select aria-label="Categoria" value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[14px]">
              <option value="">Todas as categorias</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <label className="flex items-center gap-2 text-[14px] text-muted">
              <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="size-4 accent-[var(--accent)]" /> Mostrar canceladas
            </label>
          </div>
          {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
          {q.loading && !q.data ? (
            <Skeleton className="h-72" />
          ) : items.length === 0 ? (
            <EmptyState title="Nenhuma despesa neste período" mascot="sleeping" action={<Button onClick={() => setAdding(true)}>Lançar despesa</Button>} />
          ) : (
            <ul className="overflow-hidden rounded-[20px] border border-line bg-surface/85 shadow-soft">
              {items.map((e) => (
                <li key={e.id} className={cx('flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-3 first:border-t-0', e.status === 'cancelled' && 'opacity-60')}>
                  <span className="min-w-0 flex-1 basis-52">
                    <span className="block font-semibold">{e.description || expenseLabel(e.category)}</span>
                    <span className="block text-[12.5px] text-subtle">
                      {expenseLabel(e.category)} · {refOf('expense', e.ref)} · {day(e.occurred_on)} · {e.created_by_name}
                      {e.sale_id && <> · <Link to={`/vendas/${e.sale_id}`} className="font-medium text-accent-text hover:underline">venda {refOf('sale', e.sale_ref)}</Link></>}
                      {e.acquisition_id && <> · <Link to={`/aquisicoes/${e.acquisition_id}`} className="font-medium text-accent-text hover:underline">compra {refOf('purchase', e.acquisition_ref)}</Link></>}
                      {e.trade_id && <> · <Link to={`/aquisicoes/${e.trade_id}`} className="font-medium text-accent-text hover:underline">troca {refOf('trade', e.trade_ref)}</Link></>}
                    </span>
                  </span>
                  {e.status === 'cancelled' && <Badge tone="danger">Cancelada</Badge>}
                  <span className="tabular font-semibold">{money(e.amount)}</span>
                  {e.status === 'active' && (
                    <button type="button" onClick={() => setCancelling(e)} aria-label={`Cancelar despesa ${refOf('expense', e.ref)}`} title="Cancelar com estorno" className="grid size-9 place-items-center rounded-[10px] border border-line-strong text-muted hover:border-danger/40 hover:bg-danger-soft hover:text-danger">
                      <Undo2 className="size-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className="space-y-5">
          <Panel title="Gastos no período">
            <p className="tabular text-[1.6rem] font-bold">{money(expensesTotal + cards)}</p>
            <p className="mb-4 text-[13px] text-subtle">{money(expensesTotal)} em despesas + {money(cards)} em cartas</p>
            <BarList
              label="Gastos por categoria"
              items={[
                ...EXPENSE_CATEGORIES.map((c) => ({ label: c.label, value: byCat[c.value] ?? 0 })),
                { label: CARD_PURCHASES_LABEL, value: cards, note: 'registrada em Aquisições' },
              ]}
            />
          </Panel>
          <p className="flex gap-2 rounded-2xl bg-surface-2/70 p-4 text-[13px] text-muted">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" />
            Despesas entram no lucro do período. A compra de cartas não: ela vira estoque, e o custo só conta quando a carta é vendida.
          </p>
        </aside>
      </div>
      <NewExpense open={adding} onClose={close} />
      <ConfirmDialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={doCancel}
        title={`Cancelar ${cancelling ? refOf('expense', cancelling.ref) : ''}?`}
        description={`${cancelling ? `${expenseLabel(cancelling.category)}, ${money(cancelling.amount)}. ` : ''}O valor é estornado na mesma data e a despesa fica no histórico como cancelada.`}
        confirmLabel="Cancelar despesa"
        tone="danger"
        loading={busy}
        requireReason
      />
    </>
  )
}

type Choice = ExpenseCategory | 'cartas'

function NewExpense({ open, onClose }: { open: boolean; onClose(): void }) {
  const toast = useToast()
  const [key, newKey] = useClientKey()
  const acq = useQuery('exp:acq-options', () => api.acquisitions({ from: '', to: '' }), { enabled: open })
  const [category, setCategory] = useState<Choice>('envio')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setAmount('')
      setDescription('')
      setLink('')
      setErr(null)
      setDate(todaySP())
      newKey()
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const options = (acq.data ?? []).filter((a) => a.status === 'confirmed' && a.type !== 'manual' && a.type !== 'import').slice(0, 40)
  const save = async () => {
    if (category === 'cartas') return
    const v = moneyOf(amount)
    if (!Number.isFinite(v) || v <= 0) return setErr('Informe o valor.')
    const target = options.find((o) => o.id === link)
    setBusy(true)
    try {
      await api.recordExpense({
        client_key: key, occurred_on: date, category, amount: v, description: description.trim(),
        ...(target ? (target.type === 'trade' ? { trade_id: target.id } : { acquisition_id: target.id }) : {}),
      })
      toast({ kind: 'success', title: 'Despesa lançada', body: `${expenseLabel(category)}, ${money(v)}` })
      onClose()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Lançar despesa"
      footer={category === 'cartas' ? <Button variant="ghost" onClick={onClose}>Fechar</Button> : <><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={save}>Lançar despesa</Button></>}
    >
      <div className="grid min-w-0 grid-cols-1 gap-4 pb-2">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Categoria</legend>
          <div role="radiogroup" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[...EXPENSE_CATEGORIES, { value: 'cartas' as const, label: CARD_PURCHASES_LABEL, hint: 'Cartas e selados para o estoque' }].map((c) => (
              <button key={c.value} type="button" role="radio" aria-checked={category === c.value} onClick={() => setCategory(c.value)} className={cx('rounded-2xl border px-3 py-2.5 text-left', category === c.value ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/50')}>
                <span className="block text-[14.5px] font-semibold">{c.label}</span>
                <span className="block text-[12.5px] text-muted">{c.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
        {category === 'cartas' ? (
          <div className="rounded-2xl bg-surface-2/70 p-4 text-[14px] text-muted">
            <p>Compra de estoque (cartas e selados) é registrada como aquisição: os itens entram no estoque e o valor pago sai do caixa automaticamente, sem criar uma despesa repetida.</p>
            <ButtonLink to="/aquisicoes/compra" className="mt-3" icon={<ShoppingCart className="size-4" />}>Registrar compra de cartas</ButtonLink>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Valor">{(p) => <MoneyInput id={p.id} value={amount} onChange={setAmount} />}</Field>
              <DateField value={date} onChange={setDate} />
            </div>
            <Field label="Descrição" optional>{(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} className="h-11" placeholder={category === 'envio' ? 'Ex.: Correios, pedido do Instagram' : 'Ex.: sleeves e toploaders'} />}</Field>
            <Field label="Ligar a uma compra ou troca" optional hint="Use quando o gasto faz parte de uma aquisição, como o frete de uma compra.">
              {(p) => (
                <select id={p.id} value={link} onChange={(e) => setLink(e.target.value)} aria-describedby={p.describedBy} className="h-11 w-full min-w-0 truncate rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
                  <option value="">Nenhuma</option>
                  {options.map((o) => <option key={o.id} value={o.id}>{refOf(o.type, o.ref)} · {ACQ_LABEL[o.type]} · {day(o.occurred_on)}{o.cards.length ? ` · ${o.cards.slice(0, 2).join(', ')}` : ''}</option>)}
                </select>
              )}
            </Field>
            <p className="text-[13px] text-subtle">O responsável é registrado automaticamente. Para gastos de uma venda (frete, taxa), lance pela própria venda.</p>
          </>
        )}
        {err && <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
      </div>
    </Modal>
  )
}
