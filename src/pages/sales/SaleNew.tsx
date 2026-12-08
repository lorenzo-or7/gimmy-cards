import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Minus, Plus, Search, Trash2, TriangleAlert } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, ConditionTag, LanguageTag } from '@/components/cards/CardVisuals'
import { DateField, Done, expandExpenses, ExpenseLines, MoneyInput, moneyOf, Summary, useClientKey, type ExpenseDraft } from '@/components/forms/OpForms'
import { Row } from '@/components/layout/Bits'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Button, cx, EmptyState, Field, Input, Modal, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { catalogImage, money, refOf } from '@/lib/format'
import { round2, splitAmount, todaySP } from '@/lib/inventory'
import type { CardBase, Unit } from '@/lib/types'

interface Group {
  card: CardBase
  units: Unit[]
  uniform: boolean
}
interface Line {
  cardId: string
  qty: number
  picked: string[]
  price: string
  priceMode: 'unit' | 'total'
}

/** Units are identical (same cost and condition): any of them can be chosen. */
const isUniform = (us: Unit[]) => us.every((u) => u.cost === us[0].cost && u.condition === us[0].condition)

export default function SaleNew() {
  const toast = useToast()
  const [params] = useSearchParams()
  const [key, newKey] = useClientKey()
  const pool = useQuery('sale:pool', () => api.unitPicker(''), { live: { topic: 'any' } })
  const [search, setSearch] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [expenses, setExpenses] = useState<ExpenseDraft[]>([])
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; profit: number; gross: number; n: number } | null>(null)

  const groups = useMemo(() => {
    const m = new Map<string, Group>()
    for (const u of pool.data ?? []) {
      const g = m.get(u.card_id) ?? { card: u.card!, units: [], uniform: true }
      g.units.push(u)
      m.set(u.card_id, g)
    }
    for (const g of m.values()) {
      // available before reserved, oldest first
      g.units.sort((a, b) => Number(a.status === 'reserved') - Number(b.status === 'reserved') || a.ref - b.ref)
      g.uniform = isUniform(g.units)
    }
    return m
  }, [pool.data])

  const add = (cardId: string, unitId?: string) =>
    setLines((ls) => {
      if (ls.some((l) => l.cardId === cardId)) return ls
      const g = groups.get(cardId)
      if (!g) return ls
      return [...ls, { cardId, qty: 1, picked: unitId ? [unitId] : g.uniform ? [] : [], price: '', priceMode: 'unit' }]
    })

  // deep links: /vendas/nova?carta=… or ?unidade=…
  useEffect(() => {
    if (!pool.data) return
    const unit = params.get('unidade')
    const card = params.get('carta') ?? pool.data.find((u) => u.id === unit)?.card_id
    if (card) add(card, unit ?? undefined)
  }, [pool.data]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Units chosen per line: explicit picks, or the oldest N when they are identical. */
  const chosen = (l: Line) => {
    const g = groups.get(l.cardId)
    if (!g) return []
    if (g.uniform && l.picked.length === 0) return g.units.slice(0, l.qty)
    return g.units.filter((u) => l.picked.includes(u.id))
  }
  const priced = lines.map((l) => {
    const us = chosen(l)
    const p = moneyOf(l.price || '0')
    const prices = l.priceMode === 'total' ? splitAmount(Number.isFinite(p) ? p : 0, us.map(() => 1)) : us.map(() => (Number.isFinite(p) ? p : 0))
    return { line: l, units: us, prices, valid: Number.isFinite(p) && p >= 0 && l.price.trim() !== '' }
  })
  const gross = round2(priced.reduce((a, x) => a + x.prices.reduce((s, v) => s + v, 0), 0))
  const cost = round2(priced.reduce((a, x) => a + x.units.reduce((s, u) => s + u.cost, 0), 0))
  const exp = expandExpenses(expenses)
  const extra = round2(exp.reduce((a, e) => a + (Number.isFinite(e.amount) ? e.amount : 0), 0))
  const profit = round2(gross - cost - extra)
  const nUnits = priced.reduce((a, x) => a + x.units.length, 0)

  const review = () => {
    setErr(null)
    if (!lines.length) return setErr('Selecione ao menos uma carta.')
    if (priced.some((x) => x.units.length === 0)) return setErr('Escolha as unidades de cada carta (os custos são diferentes).')
    if (priced.some((x) => !x.valid)) return setErr('Informe o preço de venda de cada carta.')
    if (exp.some((e) => !Number.isFinite(e.amount) || e.amount <= 0)) return setErr('Confira os valores das despesas.')
    setConfirm(true)
  }
  const submit = async () => {
    setBusy(true)
    try {
      const id = await api.registerSale({
        client_key: key,
        occurred_on: date,
        description: description.trim(),
        items: priced.flatMap((x) => x.units.map((u, i) => ({ unit_id: u.id, price: x.prices[i] }))),
        expenses: exp,
      })
      setConfirm(false)
      setDone({ id, profit, gross, n: nUnits })
      toast({ kind: 'success', title: 'Venda registrada', body: 'Estoque e indicadores atualizados.' })
    } catch (e) {
      setConfirm(false)
      setErr(errorMessage(e))
      void pool.reload()
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Done
        title="Venda registrada"
        actions={[
          { to: '/painel', label: 'Ver lucro atualizado', primary: true },
          { to: `/vendas/${done.id}`, label: 'Detalhes da venda' },
        ]}
      >
        <p className="tabular">
          {done.n} {done.n === 1 ? 'carta' : 'cartas'} por {money(done.gross)} ·{' '}
          <b className={done.profit < 0 ? 'text-danger' : 'text-success'}>{done.profit < 0 ? 'prejuízo de ' : 'lucro de '}{money(Math.abs(done.profit))}</b>
        </p>
        <button type="button" onClick={() => (setDone(null), setLines([]), setExpenses([]), setDescription(''), newKey(), void pool.reload())} className="mt-3 font-semibold text-accent-text hover:underline">
          Registrar outra venda
        </button>
      </Done>
    )

  const term = search.trim().toLowerCase()
  const results = [...groups.values()].filter((g) => !lines.some((l) => l.cardId === g.card.id) && (!term || [g.card.name, g.card.pokemon, g.card.collection, g.card.card_number].some((s) => s.toLowerCase().includes(term))))

  return (
    <>
      <PageTitle title="Registrar venda">Escolha as cartas, informe o preço e confira o lucro antes de confirmar.</PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Panel title="1. Cartas vendidas">
            {lines.length > 0 && (
              <ul className="mb-5 space-y-3">
                {priced.map(({ line: l, units }) => (
                  <SaleLine key={l.cardId} line={l} group={groups.get(l.cardId)} chosen={units} onChange={(nl) => setLines((ls) => ls.map((x) => (x.cardId === l.cardId ? nl : x)))} onRemove={() => setLines((ls) => ls.filter((x) => x.cardId !== l.cardId))} />
                ))}
              </ul>
            )}
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
              <label htmlFor="busca-venda" className="sr-only">Buscar carta em estoque</label>
              <input id="busca-venda" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={lines.length ? 'Adicionar outra carta…' : 'Buscar carta em estoque por nome, Pokémon ou coleção'} className="h-11 w-full rounded-2xl border border-line-strong bg-surface pr-4 pl-10 text-[15px] placeholder:text-subtle focus:border-accent focus:ring-4 focus:ring-accent/20 focus:outline-none" />
            </div>
            {pool.loading && !pool.data ? (
              <Skeleton className="mt-3 h-40" />
            ) : groups.size === 0 ? (
              <EmptyState title="Nenhuma carta disponível" mascot="sleeping">Cadastre cartas no estoque para registrar vendas.</EmptyState>
            ) : (
              (term || !lines.length) && (
                <ul className="mt-3 max-h-80 overflow-y-auto rounded-2xl border border-line" aria-label="Cartas disponíveis">
                  {results.slice(0, 30).map((g) => (
                    <li key={g.card.id} className="border-t border-line first:border-t-0">
                      <button type="button" onClick={() => (add(g.card.id), setSearch(''))} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2">
                        <CardImage path={catalogImage(g.card)} alt="" className="h-12 w-[34px] shrink-0 rounded-md" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14.5px] font-medium">{g.card.name}</span>
                          <span className="block truncate text-[12.5px] text-subtle">{g.card.collection || 'Sem coleção'} · {g.units.length} em estoque</span>
                        </span>
                        <Plus aria-hidden className="size-4 text-accent-text" />
                      </button>
                    </li>
                  ))}
                  {results.length === 0 && <li className="p-4 text-[14px] text-muted">Nenhuma carta encontrada com “{search}”.</li>}
                </ul>
              )
            )}
          </Panel>
          <Panel title="2. Data e despesas">
            <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
              <DateField label="Data da venda" value={date} onChange={setDate} />
              <Field label="Descrição" optional>
                {(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="h-11" placeholder="Ex.: venda pelo grupo do WhatsApp" />}
              </Field>
            </div>
            <div className="mt-5">
              <ExpenseLines value={expenses} onChange={setExpenses} hint="Frete, embalagem ou taxa desta venda. Entram no lucro dela." />
            </div>
          </Panel>
        </div>
        <Summary
          footer={
            <>
              {err && <p role="alert" className="mb-3 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
              <Button size="lg" className="w-full" onClick={review} disabled={!lines.length}>Revisar e confirmar</Button>
            </>
          }
        >
          <ProfitRows n={nUnits} gross={gross} cost={cost} extra={extra} profit={profit} />
        </Summary>
      </div>
      <Modal
        open={confirm}
        onClose={() => !busy && setConfirm(false)}
        title="Confirmar venda?"
        description="As unidades saem do estoque e os indicadores são atualizados. Se precisar, a venda pode ser cancelada depois (com estorno)."
        footer={<><Button variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>Voltar</Button><Button loading={busy} onClick={submit}>Confirmar venda</Button></>}
      >
        <ul className="mb-4 space-y-1.5 text-[14px]">
          {priced.flatMap((x) => x.units.map((u, i) => (
            <li key={u.id} className="tabular flex justify-between gap-3">
              <span className="min-w-0 truncate">{groups.get(x.line.cardId)?.card.name} <span className="text-subtle">{refOf('unit', u.ref)} · {u.condition ?? 'lacrado'} · custo {money(u.cost)}</span></span>
              <span className="shrink-0 font-medium">{money(x.prices[i])}</span>
            </li>
          )))}
        </ul>
        <dl className="mb-2 rounded-2xl bg-surface-2/70 px-4 py-2 text-[14px]"><ProfitRows n={nUnits} gross={gross} cost={cost} extra={extra} profit={profit} /></dl>
      </Modal>
    </>
  )
}

function ProfitRows({ n, gross, cost, extra, profit }: { n: number; gross: number; cost: number; extra: number; profit: number }) {
  return (
    <>
      <Row label="Valor bruto" value={money(gross)} sub={`${n} ${n === 1 ? 'unidade' : 'unidades'}`} />
      <Row sign="−" label="Custo das cartas" value={money(cost)} sub="custo exato das unidades escolhidas" />
      <Row sign="−" label="Despesas da venda" value={money(extra)} />
      <Row strong label={profit < 0 ? 'Prejuízo' : 'Lucro'} value={money(profit)} tone={profit < 0 ? 'danger' : profit > 0 ? 'success' : undefined} />
    </>
  )
}

function SaleLine({ line, group, chosen, onChange, onRemove }: { line: Line; group?: Group; chosen: Unit[]; onChange(l: Line): void; onRemove(): void }) {
  if (!group) return null
  const g = group
  const max = g.units.length
  const toggle = (id: string) => onChange({ ...line, picked: line.picked.includes(id) ? line.picked.filter((x) => x !== id) : [...line.picked, id] })
  const explicit = !g.uniform || line.picked.length > 0
  return (
    <li className="rounded-2xl border border-line-strong bg-surface p-3.5">
      <div className="flex items-start gap-3">
        <CardImage path={catalogImage(g.card)} alt="" className="h-16 w-[46px] shrink-0 rounded-md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{g.card.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-subtle">
            <LanguageTag value={g.card.language} note={g.card.language_note} /> {g.card.collection} · {max} em estoque
          </p>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remover ${g.card.name}`} className="grid size-9 shrink-0 place-items-center rounded-xl text-subtle hover:bg-danger-soft hover:text-danger">
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr]">
        {!explicit ? (
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Quantidade</p>
            <div className="inline-flex items-center rounded-2xl border border-line-strong">
              <button type="button" onClick={() => onChange({ ...line, qty: Math.max(1, line.qty - 1) })} disabled={line.qty <= 1} aria-label="Diminuir quantidade" className="grid size-11 place-items-center disabled:opacity-30"><Minus className="size-4" /></button>
              <span className="tabular w-14 text-center font-semibold" aria-live="polite">{line.qty} <span className="text-[12px] font-normal text-subtle">/ {max}</span></span>
              <button type="button" onClick={() => onChange({ ...line, qty: Math.min(max, line.qty + 1) })} disabled={line.qty >= max} aria-label="Aumentar quantidade" className="grid size-11 place-items-center disabled:opacity-30"><Plus className="size-4" /></button>
            </div>
            <p className="mt-1 text-[12px] text-subtle">Todas com custo {money(g.units[0].cost)} · {g.units[0].condition ?? 'lacrado'}</p>
          </div>
        ) : null}
        <div className={cx(!explicit ? '' : 'sm:col-span-2')}>
          <p className="mb-1.5 text-[13px] font-medium">Preço de venda</p>
          <div className="flex flex-wrap gap-2">
            <MoneyInput aria-label={`Preço de venda de ${g.card.name}`} value={line.price} onChange={(v) => onChange({ ...line, price: v })} className="min-w-36 flex-1" />
            <select aria-label="O preço é" value={line.priceMode} onChange={(e) => onChange({ ...line, priceMode: e.target.value as 'unit' | 'total' })} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[14px]">
              <option value="unit">por unidade</option>
              <option value="total">total das {chosen.length || 'N'}</option>
            </select>
          </div>
        </div>
      </div>
      {explicit && (
        <fieldset className="mt-3">
          <legend className="flex items-center gap-1.5 text-[13px] font-medium">
            {!g.uniform && <TriangleAlert aria-hidden className="size-3.5 text-warning" />}
            {g.uniform ? 'Unidades escolhidas' : 'Custos ou condições diferentes: escolha quais unidades saem'}
          </legend>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {g.units.map((u) => {
              const on = line.picked.includes(u.id)
              return (
                <li key={u.id}>
                  <label className={cx('flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-[13.5px]', on ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/50')}>
                    <input type="checkbox" checked={on} onChange={() => toggle(u.id)} className="size-4 accent-[var(--accent)]" />
                    <span className="tabular w-12 text-subtle">{refOf('unit', u.ref)}</span>
                    <ConditionTag value={u.condition} />
                    <span className="tabular ml-auto font-medium">custo {money(u.cost)}</span>
                    {u.status === 'reserved' && <span className="text-[11px] text-warning">reservada</span>}
                  </label>
                </li>
              )
            })}
          </ul>
        </fieldset>
      )}
    </li>
  )
}
