import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, Info } from 'lucide-react'
import { useToast } from '@/app/providers'
import { PhotoInput, useUploadPhoto } from '@/components/cards/CardVisuals'
import { CardFields, DateField, Done, emptyCard, emptyUnits, expandExpenses, expandUnits, ExpenseLines, Summary, UnitsEditor, useClientKey, type CardDraft, type ExpenseDraft } from '@/components/forms/OpForms'
import { emptyListing, listingError, listingPayload, ListingOption, type ListingDraft } from '@/components/forms/ListingOption'
import { Row } from '@/components/layout/Bits'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Button, cx, Field, Input } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { money } from '@/lib/format'
import { round2, todaySP } from '@/lib/inventory'

const MODES = [
  { value: 'purchase', label: 'Compra', hint: 'Gera saída de caixa no valor pago.' },
  { value: 'manual', label: 'Já estava no estoque', hint: 'Carta que vocês já tinham antes do sistema. Não mexe no caixa.' },
] as const

export default function CardNew() {
  const toast = useToast()
  const facets = useQuery('facets', api.facets)
  const upload = useUploadPhoto()
  const [key, newKey] = useClientKey()
  const [card, setCard] = useState<CardDraft>(emptyCard)
  const [units, setUnits] = useState(emptyUnits)
  const [mode, setMode] = useState<'purchase' | 'manual'>('purchase')
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [expenses, setExpenses] = useState<ExpenseDraft[]>([])
  const [front, setFront] = useState<File | null>(null)
  const [back, setBack] = useState<File | null>(null)
  const [listing, setListing] = useState<ListingDraft>(() => emptyListing())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [nameErr, setNameErr] = useState<string | undefined>()
  const [done, setDone] = useState<{ cardId: string; n: number; total: number; listed: boolean } | null>(null)

  const expanded = expandUnits(units)
  const total = round2(expanded.units.reduce((a, b) => a + b.cost, 0))
  const extra = round2(expandExpenses(expenses).reduce((a, b) => a + (b.amount || 0), 0))

  const save = async () => {
    setErr(null)
    if (!card.name.trim()) {
      setNameErr('Informe o nome da carta.')
      return document.getElementById('cadastro-carta')?.scrollIntoView({ behavior: 'smooth' })
    }
    setNameErr(undefined)
    if (expanded.error) return setErr(expanded.error)
    const lErr = listingError(listing)
    if (lErr) return setErr(lErr)
    const exp = expandExpenses(expenses)
    if (exp.some((e) => !Number.isFinite(e.amount) || e.amount <= 0)) return setErr('Confira os valores das despesas.')
    setBusy(true)
    try {
      const [front_path, back_path] = await Promise.all([front ? upload(front, 'front') : null, back ? upload(back, 'back') : null])
      const acqId = await api.registerAcquisition({
        kind: mode,
        client_key: key,
        occurred_on: date,
        description: description.trim(),
        items: [{ card: { ...card, name: card.name.trim(), front_path, back_path }, units: expanded.units, listing: listingPayload(listing) }],
        expenses: mode === 'purchase' ? exp : [],
      })
      const detail = await api.acquisition(acqId)
      setDone({ cardId: detail?.received[0]?.card_id ?? '', n: expanded.units.length, total, listed: listing.publish })
      toast({ kind: 'success', title: listing.publish ? 'Carta cadastrada e anunciada' : 'Carta cadastrada', body: `${expanded.units.length} ${expanded.units.length === 1 ? 'unidade entrou' : 'unidades entraram'} no estoque${listing.publish ? ' e no marketplace' : ''}.` })
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Done
        pose="collector"
        title="Carta no estoque"
        actions={[
          { to: `/estoque/${done.cardId}`, label: 'Ver carta', primary: true },
          done.listed ? { to: '/anuncios', label: 'Ver anúncios' } : { to: '/estoque', label: 'Voltar ao estoque' },
        ]}
      >
        <p>
          <b className="text-ink">{card.name}</b>: {done.n} {done.n === 1 ? 'unidade' : 'unidades'}, custo total {money(done.total)}{done.listed ? '. Anúncio publicado no marketplace' : ''}.
        </p>
        <button
          type="button"
          onClick={() => {
            setDone(null)
            setCard(emptyCard())
            setUnits(emptyUnits())
            setExpenses([])
            setListing(emptyListing())
            setFront(null)
            setBack(null)
            newKey()
          }}
          className="mt-3 font-semibold text-accent-text hover:underline"
        >
          Cadastrar outra carta
        </button>
      </Done>
    )

  return (
    <>
      <PageTitle title="Cadastrar carta">
        Uma unidade ou um lote. Cada unidade guarda o próprio custo e condição, então a venda usa sempre o custo exato.
      </PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Panel title="Carta">
            <div id="cadastro-carta" className="grid gap-6 md:grid-cols-[minmax(0,15rem)_1fr]">
              <div className="grid grid-cols-2 gap-3 self-start">
                <PhotoInput label="Frente" current={null} onFile={setFront} />
                <PhotoInput label="Verso" current={null} onFile={setBack} />
              </div>
              <CardFields value={card} onChange={setCard} facets={facets.data} errors={{ name: nameErr }} />
            </div>
          </Panel>
          <Panel title="Unidades e custo">
            <UnitsEditor value={units} onChange={setUnits} />
          </Panel>
          <Panel title="Anúncio">
            <ListingOption value={listing} onChange={setListing} units={expanded.units.length} conditions={expanded.units.map((u) => u.condition)} image="private" />
          </Panel>
          <Panel title="Como a carta entrou">
            <div role="radiogroup" aria-label="Forma de aquisição" className="grid gap-2 sm:grid-cols-2">
              {MODES.map((m) => (
                <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} onClick={() => setMode(m.value)} className={cx('rounded-2xl border p-3.5 text-left transition-colors', mode === m.value ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/50')}>
                  <span className="block text-[15px] font-semibold">{m.label}</span>
                  <span className="mt-0.5 block text-[13px] text-muted">{m.hint}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-2 text-[13.5px] text-muted">
              <ArrowLeftRight aria-hidden className="size-4 text-accent-text" />
              Recebeu numa troca? <Link to="/aquisicoes/troca" className="font-semibold text-accent-text hover:underline">Registre pela troca</Link>, que dá baixa nas cartas entregues.
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-[12rem_1fr]">
              <DateField label="Data de aquisição" value={date} onChange={setDate} />
              <Field label="Descrição" optional>
                {(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="h-11" placeholder="Ex.: comprada no evento de Curitiba" />}
              </Field>
            </div>
            {mode === 'purchase' && (
              <div className="mt-5">
                <ExpenseLines value={expenses} onChange={setExpenses} defaults="envio" hint="Ex.: frete da compra. Entra como despesa, não como custo da carta." />
              </div>
            )}
          </Panel>
        </div>
        <Summary
          footer={
            <>
              {err && <p role="alert" className="mb-3 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
              <Button size="lg" className="w-full" loading={busy} onClick={save}>{listing.publish ? 'Salvar e anunciar' : 'Salvar no estoque'}</Button>
            </>
          }
        >
          <Row label="Carta" value={<span className="block max-w-[11rem] truncate">{card.name || '—'}</span>} />
          <Row label="Unidades" value={expanded.error ? '—' : expanded.units.length} />
          <Row label="Custo em estoque" value={money(total)} />
          {mode === 'purchase' ? (
            <>
              {extra > 0 && <Row label="Despesas da compra" value={money(extra)} />}
              <Row strong label="Saída de caixa" value={money(total + extra)} />
            </>
          ) : (
            <Row strong label="Saída de caixa" value={money(0)} sub="estoque existente" />
          )}
          <p className="mt-3 flex gap-2 text-[12.5px] text-subtle">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" /> O custo só vira despesa no resultado quando a carta for vendida.
          </p>
        </Summary>
      </div>
    </>
  )
}
