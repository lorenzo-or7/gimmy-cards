import { useMemo, useState } from 'react'
import { Copy, Info, Minus, Plus, Trash2 } from 'lucide-react'
import { useToast } from '@/app/providers'
import { GivenPicker } from '@/components/forms/GivenPicker'
import { CardFields, DateField, Done, emptyCard, MoneyInput, moneyOf, Summary, useClientKey, type CardDraft } from '@/components/forms/OpForms'
import { Row } from '@/components/layout/Bits'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Button, cx, Field, Input, Modal } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api, type TradeInput } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { CONDITIONS, money, SEALED_CATEGORIES, sealedLabel } from '@/lib/format'
import { todaySP, tradeMath } from '@/lib/inventory'
import type { CardCondition, SealedCategory, TradePreview } from '@/lib/types'

interface Received {
  type: 'card' | 'sealed'
  cardId: string
  card: CardDraft
  category: SealedCategory
  condition: CardCondition
  qty: number
  /** negotiated value per unit */
  value: string
}
const newReceived = (type: Received['type'] = 'card'): Received => ({ type, cardId: '', card: emptyCard(), category: 'etb', condition: 'NM', qty: 1, value: '' })
const itemsLabel = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`

export default function TradeNew() {
  const toast = useToast()
  const [key, newKey] = useClientKey()
  const pool = useQuery('trade:pool', () => api.unitPicker(''), { live: { topic: 'any' } })
  const facets = useQuery('facets', api.facets)
  const [given, setGiven] = useState<string[]>([])
  const [received, setReceived] = useState<Received[]>([newReceived()])
  const [cashDir, setCashDir] = useState<'none' | 'paid' | 'received'>('none')
  const [cash, setCash] = useState('')
  const [givenValue, setGivenValue] = useState('')
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [preview, setPreview] = useState<TradePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const units = useMemo(() => pool.data ?? [], [pool.data])
  const givenUnits = units.filter((u) => given.includes(u.id))
  const cashValue = cashDir === 'none' ? 0 : moneyOf(cash || '0')
  const perUnit = received.flatMap((r) => Array<number>(r.qty).fill(moneyOf(r.value || '0') || 0))
  const live = tradeMath(givenUnits.map((u) => u.cost), cashDir === 'paid' ? cashValue || 0 : 0, cashDir === 'received' ? cashValue || 0 : 0, perUnit)
  const receivedUnits = perUnit.length
  const negotiatedGiven = moneyOf(givenValue || '0') || 0

  const payload = (): TradeInput => ({
    client_key: key,
    occurred_on: date,
    description: description.trim(),
    given_unit_ids: given,
    given_value: negotiatedGiven,
    cash_paid: cashDir === 'paid' ? cashValue : 0,
    cash_received: cashDir === 'received' ? cashValue : 0,
    received: received.map((r) => ({
      ...(r.cardId
        ? { card_id: r.cardId }
        : { card: { ...r.card, name: r.card.name.trim(), ...(r.type === 'sealed' ? { kind: 'sealed' as const, sealed_category: r.category, pokemon: '', card_number: '' } : {}) } }),
      ...(r.type === 'card' ? { condition: r.condition } : {}),
      qty: r.qty,
      assigned_value: moneyOf(r.value || '0'),
    })),
  })

  const review = async () => {
    setErr(null)
    if (!given.length) return setErr('Selecione o que vocês entregaram.')
    if (received.some((r) => !r.cardId && !r.card.name.trim())) return setErr('Informe o nome de cada item recebido.')
    if (givenValue && !Number.isFinite(moneyOf(givenValue))) return setErr('Confira o valor negociado do que vocês entregaram.')
    if (received.some((r) => !Number.isFinite(moneyOf(r.value || '0')))) return setErr('Confira os valores atribuídos.')
    if (cashDir !== 'none' && (!Number.isFinite(cashValue) || cashValue <= 0)) return setErr('Informe o valor da diferença em dinheiro.')
    setBusy(true)
    try {
      setPreview(await api.tradePreview(payload()))
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const submit = async () => {
    setBusy(true)
    try {
      const id = await api.registerTrade(payload())
      setPreview(null)
      setDone(id)
      toast({ kind: 'success', title: 'Troca registrada' })
    } catch (e) {
      setPreview(null)
      setErr(errorMessage(e))
      void pool.reload()
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Done pose="happy" title="Troca registrada" actions={[{ to: `/aquisicoes/${done}`, label: 'Ver troca', primary: true }, { to: '/estoque', label: 'Ir para o estoque' }]}>
        <p>O que vocês entregaram saiu do estoque e os itens recebidos entraram com o custo calculado.</p>
        <button type="button" onClick={() => (setDone(null), setGiven([]), setReceived([newReceived()]), setCash(''), setGivenValue(''), setCashDir('none'), setDescription(''), newKey(), void pool.reload())} className="mt-3 font-semibold text-accent-text hover:underline">Registrar outra troca</button>
      </Done>
    )

  return (
    <>
      <div className="pb-24 lg:pb-0">
      <PageTitle title="Registrar troca">Cartas, produtos selados e dinheiro, em qualquer combinação. Tudo é salvo de uma vez, ou nada é salvo.</PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Panel title="1. O que vocês entregam" action={<span className="tabular text-[13px] text-subtle">{itemsLabel(given.length)}</span>}>
            <GivenPicker units={units} loading={pool.loading && !pool.data} value={given} onChange={setGiven} />
            {given.length > 0 && (
              <Field label="Valor negociado do que vocês entregam" optional hint="Só para registro da negociação. Não vira lucro: o resultado usa o custo." className="mt-4 max-w-sm">
                {(p) => <MoneyInput id={p.id} value={givenValue} onChange={setGivenValue} aria-describedby={p.describedBy} />}
              </Field>
            )}
          </Panel>

          <Panel title="2. O que vocês recebem" action={<span className="tabular text-[13px] text-subtle">{receivedUnits} {receivedUnits === 1 ? 'unidade' : 'unidades'}</span>}>
            <ul className="space-y-4">
              {received.map((r, i) => (
                <li key={i} className="rounded-2xl border border-line-strong p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[14px] font-semibold">Item recebido {i + 1}</p>
                    <span className="flex gap-1">
                      <button type="button" onClick={() => setReceived([...received.slice(0, i + 1), { ...r }, ...received.slice(i + 1)])} aria-label={`Duplicar item recebido ${i + 1}`} title="Duplicar (outra condição ou valor)" className="grid size-9 place-items-center rounded-xl text-subtle hover:bg-surface-2 hover:text-ink"><Copy className="size-4" /></button>
                      <button type="button" onClick={() => setReceived(received.filter((_, j) => j !== i))} disabled={received.length === 1} aria-label={`Remover item recebido ${i + 1}`} className="grid size-9 place-items-center rounded-xl text-subtle hover:bg-danger-soft hover:text-danger disabled:opacity-30"><Trash2 className="size-4" /></button>
                    </span>
                  </div>
                  <div role="radiogroup" aria-label={`Tipo do item recebido ${i + 1}`} className="mb-4 grid grid-cols-2 gap-2">
                    {([['card', 'Carta'], ['sealed', 'Produto selado']] as const).map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={r.type === v} onClick={() => setReceived(received.map((x, j) => (j === i ? { ...x, type: v, cardId: '' } : x)))} className={cx('h-10 rounded-xl border text-[14px] font-medium', r.type === v ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>{l}</button>
                    ))}
                  </div>
                  <Field label={r.type === 'sealed' ? 'Produto' : 'Carta'} className="mb-4">
                    {(p) => (
                      <select id={p.id} value={r.cardId} onChange={(e) => setReceived(received.map((x, j) => (j === i ? { ...x, cardId: e.target.value } : x)))} className="h-11 w-full min-w-0 truncate rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
                        <option value="">{r.type === 'sealed' ? '+ Novo produto' : '+ Nova carta'}</option>
                        {facets.data?.cards.filter((c) => c.kind === r.type).map((c) => <option key={c.id} value={c.id}>{c.name}{c.kind === 'sealed' ? ` · ${sealedLabel(c.sealed_category)}` : c.collection ? ` · ${c.collection}` : ''} ({c.language})</option>)}
                      </select>
                    )}
                  </Field>
                  {!r.cardId && r.type === 'sealed' && (
                    <Field label="Categoria" className="mb-4">
                      {(p) => (
                        <select id={p.id} value={r.category} onChange={(e) => setReceived(received.map((x, j) => (j === i ? { ...x, category: e.target.value as SealedCategory } : x)))} className="h-11 w-full rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
                          {SEALED_CATEGORIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                        </select>
                      )}
                    </Field>
                  )}
                  {!r.cardId && <CardFields value={r.card} onChange={(card) => setReceived(received.map((x, j) => (j === i ? { ...x, card } : x)))} facets={facets.data} compact sealed={r.type === 'sealed'} />}
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <p className="mb-2 text-sm font-medium" id={`rq-${i}`}>Quantidade</p>
                      <div role="group" aria-labelledby={`rq-${i}`} className="flex h-11 items-stretch overflow-hidden rounded-2xl border border-line-strong">
                        <button type="button" aria-label="Diminuir" disabled={r.qty <= 1} onClick={() => setReceived(received.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))} className="grid w-11 place-items-center text-muted hover:bg-surface-2 disabled:opacity-30"><Minus className="size-4" /></button>
                        <span className="tabular grid flex-1 place-items-center border-x border-line-strong font-semibold" aria-live="polite">{r.qty}</span>
                        <button type="button" aria-label="Aumentar" disabled={r.qty >= 100} onClick={() => setReceived(received.map((x, j) => (j === i ? { ...x, qty: Math.min(100, x.qty + 1) } : x)))} className="grid w-11 place-items-center text-muted hover:bg-surface-2 disabled:opacity-30"><Plus className="size-4" /></button>
                      </div>
                    </div>
                    {r.type === 'card' ? <Field label="Condição">
                      {(p) => (
                        <select id={p.id} value={r.condition} onChange={(e) => setReceived(received.map((x, j) => (j === i ? { ...x, condition: e.target.value as CardCondition } : x)))} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
                          {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.value} · {c.label}</option>)}
                        </select>
                      )}
                    </Field> : <div className="hidden sm:block" />}
                    <Field label="Valor negociado (cada)" hint="Usado para dividir o custo entre os itens recebidos. Nunca conta como lucro.">
                      {(p) => <MoneyInput id={p.id} value={r.value} onChange={(v) => setReceived(received.map((x, j) => (j === i ? { ...x, value: v } : x)))} aria-describedby={p.describedBy} />}
                    </Field>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setReceived([...received, newReceived('card')])}><Plus className="size-4" /> Carta</Button>
              <Button variant="outline" onClick={() => setReceived([...received, newReceived('sealed')])}><Plus className="size-4" /> Produto selado</Button>
            </div>
          </Panel>

          <Panel title="3. Diferença em dinheiro e data">
            <p className="mb-3 text-[14px] text-muted">Escolha a direção. O sistema não decide sozinho quem pagou.</p>
            <div role="radiogroup" aria-label="Diferença em dinheiro" className="grid gap-2 sm:grid-cols-3">
              {([['none', 'Sem dinheiro'], ['paid', 'A Gimmy pagou'], ['received', 'A Gimmy recebeu']] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={cashDir === v} onClick={() => setCashDir(v)} className={cx('h-11 rounded-2xl border text-[14.5px] font-medium', cashDir === v ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/50')}>{l}</button>
              ))}
            </div>
            {cashDir !== 'none' && (
              <Field label={cashDir === 'paid' ? 'Valor pago' : 'Valor recebido'} className="mt-4 max-w-xs">{(p) => <MoneyInput id={p.id} value={cash} onChange={setCash} />}</Field>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-[12rem_1fr]">
              <DateField label="Data da troca" value={date} onChange={setDate} />
              <Field label="Descrição" optional>{(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="h-11" placeholder="Ex.: troca no encontro de sábado" />}</Field>
            </div>
          </Panel>
        </div>

        <Summary title="Prévia da troca" footer={<>{err && <p role="alert" className="mb-3 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}<Button size="lg" className="w-full" loading={busy} onClick={review}>Revisar valores</Button></>}>
          {negotiatedGiven > 0 && <Row label="Negociado: o que vocês entregam" value={money(negotiatedGiven)} />}
          <Row label="Negociado: o que vocês recebem" value={money(live.received_value)} sub={`${receivedUnits} ${receivedUnits === 1 ? 'unidade' : 'unidades'}`} />
          <div className="my-2 border-t border-line" />
          <Row label="Custo contábil do que sai" value={money(live.given_cost)} sub={`${itemsLabel(given.length)}, custo registrado`} />
          {cashDir === 'paid' && <Row sign="+" label="Dinheiro pago" value={money(cashValue || 0)} />}
          {cashDir === 'received' && <Row sign="−" label="Dinheiro recebido" value={money(cashValue || 0)} />}
          <Row strong label="Custo atribuído ao que entra" value={money(live.cost_basis)} />
          {live.realized_gain > 0 && <Row label="Ganho realizado (dinheiro)" value={money(live.realized_gain)} tone="success" />}
          <p className="mt-3 flex gap-2 text-[12.5px] text-subtle"><Info aria-hidden className="mt-0.5 size-3.5 shrink-0" /> Valores negociados não são lucro. O lucro só aparece quando o item for vendido, ou quando o dinheiro recebido passa do custo do que saiu.</p>
        </Summary>
      </div>
      </div>
      <div className="safe-bottom fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0 flex-1 text-[12.5px] leading-tight text-subtle">
            <p>Sai: <b className="tabular text-ink">{itemsLabel(given.length)}</b> · Entra: <b className="tabular text-ink">{receivedUnits}</b>{cashDir !== 'none' && <> · {cashDir === 'paid' ? 'pagamos' : 'recebemos'} <b className="tabular text-ink">{money(cashValue || 0)}</b></>}</p>
            <p>Custo do que entra: <b className="tabular text-ink">{money(live.cost_basis)}</b></p>
          </div>
          <Button loading={busy} onClick={review}>Revisar</Button>
        </div>
      </div>

      <Modal
        open={!!preview}
        onClose={() => !busy && setPreview(null)}
        title="Confirmar troca?"
        description="Confira antes de confirmar. Saída, entrada e dinheiro são salvos juntos."
        size="lg"
        footer={<><Button variant="ghost" onClick={() => setPreview(null)} disabled={busy}>Voltar e ajustar</Button><Button loading={busy} onClick={submit}>Confirmar troca</Button></>}
      >
        {preview && (
          <div className="space-y-4 pb-2 text-[14px]">
            <dl className="rounded-2xl bg-surface-2/70 px-4 py-2">
              {preview.given_value > 0 && <Row label="Valor negociado do que sai" value={money(preview.given_value)} />}
              <Row label="Valor negociado do que entra" value={money(preview.received_value)} />
              <Row label="Custo contábil do que sai" value={money(preview.given_cost)} />
              <Row sign="+" label="Dinheiro pago" value={money(preview.cash_paid)} />
              <Row sign="−" label="Dinheiro recebido" value={money(preview.cash_received)} />
              <Row strong label="Custo atribuído ao que entra" value={money(preview.cost_basis)} />
              {preview.realized_gain > 0 && <Row label="Ganho realizado (dinheiro acima do custo)" value={money(preview.realized_gain)} tone="success" />}
            </dl>
            <div>
              <p className="mb-2 font-semibold">Como o custo fica dividido</p>
              <ul className="space-y-1.5">
                {received.map((r, i) => {
                  const start = received.slice(0, i).reduce((a, x) => a + x.qty, 0)
                  const part = preview.allocation.slice(start, start + r.qty)
                  const sum = part.reduce((a, b) => a + b, 0)
                  return (
                    <li key={i} className="tabular flex justify-between gap-3">
                      <span className="min-w-0 truncate">{r.qty}× {r.cardId ? facets.data?.cards.find((c) => c.id === r.cardId)?.name : r.card.name} <span className="text-subtle">· {r.type === 'sealed' ? 'lacrado' : r.condition} · negociado {money(moneyOf(r.value || '0'))} cada</span></span>
                      <b className="shrink-0">{money(sum)}{r.qty > 1 && <span className="font-normal text-subtle"> ({money(part[0])} cada)</span>}</b>
                    </li>
                  )
                })}
              </ul>
              <p className="mt-2 text-[12.5px] text-subtle">Custo dividido na proporção do valor negociado de cada unidade (partes iguais se nenhum valor foi informado). A diferença estimada de {money(preview.estimated_difference)} não entra no lucro.</p>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
