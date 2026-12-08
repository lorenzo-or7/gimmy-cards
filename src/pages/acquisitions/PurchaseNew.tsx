import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage } from '@/components/cards/CardVisuals'
import { CardFields, DateField, Done, emptyCard, emptyUnits, expandExpenses, expandUnits, ExpenseLines, Summary, UnitsEditor, useClientKey, type CardDraft, type ExpenseDraft, type UnitsDraft } from '@/components/forms/OpForms'
import { Row } from '@/components/layout/Bits'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Button, Field, Input } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { catalogImage, money } from '@/lib/format'
import { round2, todaySP } from '@/lib/inventory'
import type { Facets } from '@/lib/types'

interface Item {
  cardId: string // '' = new card
  card: CardDraft
  units: UnitsDraft
}
const newItem = (cardId = ''): Item => ({ cardId, card: emptyCard(), units: emptyUnits() })

export default function PurchaseNew() {
  const toast = useToast()
  const [params] = useSearchParams()
  const facets = useQuery('facets', api.facets)
  const [key, newKey] = useClientKey()
  const [items, setItems] = useState<Item[]>([newItem(params.get('carta') ?? '')])
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [expenses, setExpenses] = useState<ExpenseDraft[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; n: number; total: number } | null>(null)
  useEffect(() => {
    const c = params.get('carta')
    if (c) setItems((is) => (is.length === 1 && !is[0].cardId ? [newItem(c)] : is))
  }, [params])

  const expanded = items.map((i) => expandUnits(i.units))
  const total = round2(expanded.reduce((a, e) => a + e.units.reduce((s, u) => s + u.cost, 0), 0))
  const exp = expandExpenses(expenses)
  const extra = round2(exp.reduce((a, e) => a + (Number.isFinite(e.amount) ? e.amount : 0), 0))
  const nUnits = expanded.reduce((a, e) => a + e.units.length, 0)

  const save = async () => {
    setErr(null)
    if (items.some((i) => !i.cardId && !i.card.name.trim())) return setErr('Informe o nome de cada carta nova.')
    const bad = expanded.find((e) => e.error)
    if (bad) return setErr(bad.error)
    if (exp.some((e) => !Number.isFinite(e.amount) || e.amount <= 0)) return setErr('Confira os valores das despesas.')
    setBusy(true)
    try {
      const id = await api.registerAcquisition({
        kind: 'purchase', client_key: key, occurred_on: date, description: description.trim(), expenses: exp,
        items: items.map((i, n) => ({ ...(i.cardId ? { card_id: i.cardId } : { card: { ...i.card, name: i.card.name.trim() } }), units: expanded[n].units })),
      })
      setDone({ id, n: nUnits, total })
      toast({ kind: 'success', title: 'Compra registrada' })
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Done pose="collector" title="Compra registrada" actions={[{ to: `/aquisicoes/${done.id}`, label: 'Ver compra', primary: true }, { to: '/estoque', label: 'Ir para o estoque' }]}>
        <p className="tabular">{done.n} {done.n === 1 ? 'unidade entrou' : 'unidades entraram'} no estoque · {money(done.total)} em cartas.</p>
        <button type="button" onClick={() => (setDone(null), setItems([newItem()]), setExpenses([]), setDescription(''), newKey())} className="mt-3 font-semibold text-accent-text hover:underline">Registrar outra compra</button>
      </Done>
    )

  return (
    <>
      <PageTitle title="Registrar compra">Cartas compradas entram no estoque com o custo de cada unidade. O valor pago sai do caixa.</PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {items.map((it, i) => (
            <Panel
              key={i}
              title={`Carta ${i + 1}`}
              action={items.length > 1 && (
                <button type="button" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={`Remover carta ${i + 1}`} className="grid size-9 place-items-center rounded-xl text-subtle hover:bg-danger-soft hover:text-danger">
                  <Trash2 className="size-4" />
                </button>
              )}
            >
              <ItemEditor item={it} facets={facets.data} onChange={(v) => setItems(items.map((x, j) => (j === i ? v : x)))} />
            </Panel>
          ))}
          <Button variant="outline" onClick={() => setItems([...items, newItem()])}><Plus className="size-4" /> Adicionar outra carta à compra</Button>
          <Panel title="Data e despesas">
            <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
              <DateField label="Data da compra" value={date} onChange={setDate} />
              <Field label="Descrição" optional>
                {(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="h-11" placeholder="Ex.: lote comprado de colecionador" />}
              </Field>
            </div>
            <p className="mt-3 text-[13px] text-subtle">Não é preciso identificar o vendedor.</p>
            <div className="mt-5">
              <ExpenseLines value={expenses} onChange={setExpenses} defaults="envio" hint="Ex.: frete ou taxa da compra. Ficam ligadas a esta compra como despesa." />
            </div>
          </Panel>
        </div>
        <Summary footer={<>{err && <p role="alert" className="mb-3 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}<Button size="lg" className="w-full" loading={busy} onClick={save}>Registrar compra</Button></>}>
          <Row label="Unidades" value={nUnits} />
          <Row label="Valor pago pelas cartas" value={money(total)} sub="vira custo em estoque" />
          {extra > 0 && <Row label="Despesas da compra" value={money(extra)} />}
          <Row strong label="Saída de caixa" value={money(total + extra)} />
        </Summary>
      </div>
    </>
  )
}

function ItemEditor({ item, facets, onChange }: { item: Item; facets?: Facets; onChange(v: Item): void }) {
  const existing = facets?.cards.find((c) => c.id === item.cardId)
  return (
    <div className="space-y-5">
      <Field label="Carta">
        {(p) => (
          <select id={p.id} value={item.cardId} onChange={(e) => onChange({ ...item, cardId: e.target.value })} className="h-11 w-full rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
            <option value="">+ Nova carta (ainda não cadastrada)</option>
            {facets?.cards.filter((c) => c.kind === 'card').map((c) => <option key={c.id} value={c.id}>{c.name}{c.collection ? ` · ${c.collection}` : ''}{c.card_number ? ` ${c.card_number}` : ''} ({c.language})</option>)}
          </select>
        )}
      </Field>
      {existing ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface-2/70 p-3">
          <CardImage path={catalogImage(existing)} alt="" className="h-14 w-10 rounded-md" />
          <p className="text-[14px] text-muted">As novas unidades entram na carta <b className="text-ink">{existing.name}</b>, que já está cadastrada.</p>
        </div>
      ) : (
        <CardFields value={item.card} onChange={(card) => onChange({ ...item, card })} facets={facets} compact />
      )}
      <UnitsEditor value={item.units} onChange={(units) => onChange({ ...item, units })} costLabel="Valor pago" />
    </div>
  )
}
