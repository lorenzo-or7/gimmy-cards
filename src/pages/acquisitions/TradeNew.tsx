/**
 * Registrar troca (V9.2), in four short steps:
 *  1. what Gimmy hands over (units that leave the stock),
 *  2. what Gimmy receives (always NEW units: TCGdex, a registered card's data,
 *     manual card or sealed product), optionally listed right away,
 *  3. the cash difference, with an explicit direction,
 *  4. review and confirm (one atomic operation on the server).
 * Moving between steps never loses what was filled in.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, Info, Minus, PackageOpen, PencilLine, Plus, Search, Sparkles, Trash2, X } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, ConditionTag } from '@/components/cards/CardVisuals'
import { Flag } from '@/components/cards/Flag'
import { GivenPicker } from '@/components/forms/GivenPicker'
import { emptyListing, listingError, listingPayload, ListingOption, type ListingDraft } from '@/components/forms/ListingOption'
import { CardFields, DateField, Done, emptyCard, MoneyInput, moneyOf, useClientKey, type CardDraft } from '@/components/forms/OpForms'
import { TcgFinder, useTcgLang } from '@/components/forms/TcgFinder'
import { Row } from '@/components/layout/Bits'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Button, ChipGroup, cx, Field, Input, Select, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api, type TradeInput } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { catalogImage, CONDITIONS, LANGUAGES, money, refOf, SEALED_CATEGORIES, sealedLabel } from '@/lib/format'
import { todaySP, tradeMath } from '@/lib/inventory'
import { pokemonOf, snapshotOf, tcgLangMeta, type TcgCard } from '@/lib/tcgdex'
import type { CardCondition, Facets, SealedCategory, TradePreview, Unit } from '@/lib/types'

type Source = 'tcg' | 'catalog' | 'manual' | 'sealed_catalog' | 'sealed_new'
interface Received {
  key: string
  source: Source
  /** registered catalog item whose data is reused (a NEW unit is created) */
  cardId: string
  tcg: TcgCard | null
  /** manual card / new sealed product */
  card: CardDraft
  category: SealedCategory
  /** display */
  name: string
  sub: string
  image: string | null
  condition: CardCondition
  qty: number
  /** negotiated value per unit */
  value: string
  listing: ListingDraft
}
const isSealed = (r: Pick<Received, 'source'>) => r.source === 'sealed_catalog' || r.source === 'sealed_new'
const nameOf = (r: Received) => (r.source === 'manual' || r.source === 'sealed_new' ? r.card.name.trim() : r.name) || (isSealed(r) ? 'Produto selado sem nome' : 'Carta sem nome')
let seq = 0
const base = (p: Partial<Received> & Pick<Received, 'source'>): Received => ({
  key: `r${++seq}`, cardId: '', tcg: null, card: emptyCard(), category: 'etb', name: '', sub: '', image: null, condition: 'NM', qty: 1, value: '', listing: emptyListing(), ...p,
})

type CashDir = 'none' | 'paid' | 'received'
const STEPS = ['O que a Gimmy entrega', 'O que a Gimmy recebe', 'Diferença em dinheiro', 'Revisar e confirmar'] as const
const STEP_SHORT = ['Entrega', 'Recebe', 'Dinheiro', 'Revisar'] as const
const items = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`
const unitsTxt = (n: number) => `${n} ${n === 1 ? 'unidade' : 'unidades'}`

export default function TradeNew() {
  const toast = useToast()
  const [key, newKey] = useClientKey()
  const pool = useQuery('trade:pool', () => api.unitPicker(''), { live: { topic: 'any' } })
  const facets = useQuery('facets', api.facets)
  const [step, setStep] = useState(0)
  const [given, setGiven] = useState<string[]>([])
  const [givenValue, setGivenValue] = useState('')
  const [received, setReceived] = useState<Received[]>([])
  const [cashDir, setCashDir] = useState<CashDir>('none')
  const [cash, setCash] = useState('')
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [preview, setPreview] = useState<TradePreview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; listed: number } | null>(null)
  const headRef = useRef<HTMLHeadingElement>(null)
  const first = useRef(true)

  const units = useMemo(() => pool.data ?? [], [pool.data])
  const givenUnits = units.filter((u) => given.includes(u.id))
  const cashValue = cashDir === 'none' ? 0 : moneyOf(cash || '0')
  const perUnit = received.flatMap((r) => Array<number>(r.qty).fill(moneyOf(r.value || '0') || 0))
  const live = tradeMath(givenUnits.map((u) => u.cost), cashDir === 'paid' ? cashValue || 0 : 0, cashDir === 'received' ? cashValue || 0 : 0, perUnit)
  const receivedUnits = perUnit.length
  const listed = received.filter((r) => r.listing.publish).length

  const update = (k: string, p: Partial<Received>) => setReceived((rs) => rs.map((r) => (r.key === k ? { ...r, ...p } : r)))

  /** First problem of a step, or null. */
  const problem = (s: number): string | null => {
    if (s === 0) {
      if (!given.length) return 'Marque ao menos um item que a Gimmy entrega.'
      if (givenValue && !Number.isFinite(moneyOf(givenValue))) return 'Confira o valor negociado do que a Gimmy entrega.'
    }
    if (s === 1) {
      if (!received.length) return 'Adicione ao menos um item que a Gimmy recebe.'
      for (const r of received) {
        if ((r.source === 'manual' || r.source === 'sealed_new') && !r.card.name.trim()) return `Informe o nome ${isSealed(r) ? 'do produto selado' : 'da carta'} recebida.`
        if (!Number.isFinite(moneyOf(r.value || '0'))) return `Confira o valor negociado de ${nameOf(r)}.`
        const l = listingError(r.listing, nameOf(r))
        if (l) return l
      }
    }
    if (s === 2 && cashDir !== 'none' && (!Number.isFinite(cashValue) || cashValue <= 0)) return `Informe quanto a Gimmy ${cashDir === 'paid' ? 'paga' : 'recebe'}, ou escolha “Sem diferença em dinheiro”.`
    return null
  }

  const go = (to: number) => {
    setErr(null)
    for (let s = step; s < to; s++) {
      const p = problem(s)
      if (p) {
        setStep(s)
        return setErr(p)
      }
    }
    setStep(to)
  }

  useEffect(() => {
    if (first.current) return void (first.current = false)
    headRef.current?.focus({ preventScroll: true })
    headRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [step])

  const payload = (): TradeInput => ({
    client_key: key,
    occurred_on: date,
    description: description.trim(),
    given_unit_ids: given,
    given_value: moneyOf(givenValue || '0') || 0,
    cash_paid: cashDir === 'paid' ? cashValue : 0,
    cash_received: cashDir === 'received' ? cashValue : 0,
    received: received.map((r) => ({
      ...(r.source === 'tcg' && r.tcg
        ? { card: { name: r.tcg.name, pokemon: pokemonOf(r.tcg), collection: r.tcg.set?.name ?? '', card_number: r.tcg.number, language: tcgLangMeta(r.tcg.lang).card, api_id: r.tcg.id, api_lang: r.tcg.lang, api_image: r.tcg.image, api_snapshot: snapshotOf(r.tcg) } }
        : r.source === 'catalog' || r.source === 'sealed_catalog'
          ? { card_id: r.cardId }
          : r.source === 'sealed_new'
            ? { card: { name: r.card.name.trim(), kind: 'sealed' as const, sealed_category: r.category, language: r.card.language, collection: r.card.collection.trim(), pokemon: '', card_number: '' } }
            : { card: { ...r.card, name: r.card.name.trim() } }),
      ...(isSealed(r) ? {} : { condition: r.condition }),
      qty: r.qty,
      assigned_value: moneyOf(r.value || '0') || 0,
      listing: listingPayload(r.listing),
    })),
  })

  // step 4: the server computes the numbers that will be saved
  useEffect(() => {
    if (step !== 3) return
    let alive = true
    setPreview(null)
    setPreviewing(true)
    api.tradePreview(payload()).then(
      (p) => alive && setPreview(p),
      (e) => alive && setErr(errorMessage(e)),
    ).finally(() => alive && setPreviewing(false))
    return () => {
      alive = false
    }
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (busy) return
    setErr(null)
    for (let s = 0; s < 3; s++) {
      const p = problem(s)
      if (p) return (setStep(s), setErr(p))
    }
    setBusy(true)
    try {
      const id = await api.registerTrade(payload())
      setDone({ id, listed })
      toast({ kind: 'success', title: 'Troca registrada', body: listed ? `${listed} ${listed === 1 ? 'anúncio publicado' : 'anúncios publicados'} no marketplace.` : undefined })
    } catch (e) {
      setErr(errorMessage(e))
      void pool.reload()
    } finally {
      setBusy(false)
    }
  }

  const restart = () => {
    setDone(null)
    setStep(0)
    setGiven([])
    setGivenValue('')
    setReceived([])
    setCashDir('none')
    setCash('')
    setDescription('')
    setErr(null)
    newKey()
    void pool.reload()
    void facets.reload()
  }

  if (done)
    return (
      <Done pose="happy" title="Troca registrada" actions={[{ to: `/aquisicoes/${done.id}`, label: 'Ver troca', primary: true }, done.listed ? { to: '/anuncios', label: 'Ver anúncios' } : { to: '/estoque', label: 'Ir para o estoque' }]}>
        <p>O que a Gimmy entregou saiu do estoque e os itens recebidos entraram como unidades novas, com o custo calculado.{done.listed > 0 && ` ${done.listed === 1 ? 'Um item recebido já está anunciado' : `${done.listed} itens recebidos já estão anunciados`} no marketplace.`}</p>
        <button type="button" onClick={restart} className="mt-3 font-semibold text-accent-text hover:underline">Registrar outra troca</button>
      </Done>
    )

  const last = step === 3
  const next = () => (last ? void submit() : go(step + 1))

  return (
    <>
      <div className="pb-32 lg:pb-0">
        <PageTitle title="Registrar troca">Quatro passos curtos. Nada é salvo antes da confirmação, e tudo é salvo de uma vez.</PageTitle>

        <nav aria-label="Etapas da troca" className="mb-5">
          <ol className="grid grid-cols-4 gap-1.5 sm:gap-2">
            {STEPS.map((label, i) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => (i < step ? (setErr(null), setStep(i)) : i > step && go(i))}
                  aria-current={i === step ? 'step' : undefined}
                  className={cx(
                    'flex h-full w-full flex-col items-start gap-1 rounded-2xl border px-2.5 py-2 text-left transition-colors sm:flex-row sm:items-center sm:gap-2.5 sm:px-3',
                    i === step ? 'border-accent bg-accent-soft' : i < step ? 'border-line-strong hover:border-accent/50' : 'border-line text-muted hover:border-line-strong',
                  )}
                >
                  <span className={cx('tabular grid size-6 shrink-0 place-items-center rounded-full text-[12.5px] font-bold', i < step ? 'bg-accent text-accent-ink' : i === step ? 'border-2 border-accent text-accent-text' : 'border border-line-strong')}>
                    {i < step ? <Check aria-hidden className="size-3.5" /> : i + 1}
                  </span>
                  <span className="min-w-0 text-[12.5px] leading-tight font-semibold sm:text-[13.5px]">
                    <span className="sm:hidden">{STEP_SHORT[i]}</span>
                    <span className="hidden sm:inline">{label}</span>
                    <span className="sr-only">{i < step ? ' (feito)' : ''}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-labelledby="troca-etapa" className="min-w-0 scroll-mt-24">
            <h2 id="troca-etapa" ref={headRef} tabIndex={-1} className="mb-1 text-[19px] font-bold focus:outline-none">
              <span className="text-subtle">{step + 1}.</span> {STEPS[step]}
            </h2>

            {step === 0 && (
              <>
                <StepIntro tone="out">Marque as unidades do estoque que vão para o cliente. Elas saem do estoque quando a troca for confirmada.</StepIntro>
                <Panel>
                  <GivenPicker units={units} loading={pool.loading && !pool.data} value={given} onChange={setGiven} />
                  {givenUnits.length > 0 && (
                    <div className="mt-4">
                      <p className="mb-2 text-[13.5px] font-semibold">Vão sair do estoque ({items(givenUnits.length)})</p>
                      <ul className="flex flex-wrap gap-2">
                        {givenUnits.map((u) => (
                          <li key={u.id} className="inline-flex max-w-full items-center gap-2 rounded-full border border-warning/35 bg-warning-soft py-1 pr-1 pl-3 text-[13px]">
                            <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-warning" />
                            <span className="min-w-0 truncate"><b className="font-semibold">{u.card?.name}</b> · {u.condition ?? 'lacrado'} · custo {money(u.cost)}</span>
                            <button type="button" onClick={() => setGiven(given.filter((x) => x !== u.id))} aria-label={`Tirar ${u.card?.name} (${refOf('unit', u.ref)}) da troca`} className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-surface-2"><X className="size-3.5" /></button>
                          </li>
                        ))}
                      </ul>
                      <Field label="Valor negociado do que a Gimmy entrega" optional hint="Só para registro da negociação. Não vira lucro: o resultado usa o custo registrado." className="mt-4 max-w-sm">
                        {(p) => <MoneyInput id={p.id} value={givenValue} onChange={setGivenValue} aria-describedby={p.describedBy} />}
                      </Field>
                    </div>
                  )}
                </Panel>
              </>
            )}

            {step === 1 && (
              <>
                <StepIntro tone="in">Cada item recebido entra no estoque como <b>unidade nova</b>, com custo, condição e histórico próprios. Nada do que já está no estoque é mexido.</StepIntro>
                {received.length > 0 && (
                  <ul className="mb-4 space-y-3" aria-label="Itens recebidos">
                    {received.map((r) => <ReceivedCard key={r.key} r={r} facets={facets.data} onChange={(p) => update(r.key, p)} onRemove={() => setReceived(received.filter((x) => x.key !== r.key))} invalid={!!err} />)}
                  </ul>
                )}
                <AddReceived open={received.length === 0} facets={facets.data} onAdd={(r) => (setReceived((rs) => [...rs, r]), setErr(null))} />
              </>
            )}

            {step === 2 && (
              <>
                <StepIntro>Escolha a direção do dinheiro. O sistema não decide sozinho quem pagou.</StepIntro>
                <Panel>
                  <div role="radiogroup" aria-label="Diferença em dinheiro" className="grid gap-2 sm:grid-cols-3">
                    {([
                      ['none', 'Sem diferença em dinheiro', 'Só itens por itens'],
                      ['paid', 'A Gimmy paga', 'O dinheiro sai do caixa'],
                      ['received', 'A Gimmy recebe', 'O dinheiro entra no caixa'],
                    ] as const).map(([v, l, h]) => (
                      <button key={v} type="button" role="radio" aria-checked={cashDir === v} onClick={() => (setCashDir(v), setErr(null))} className={cx('rounded-2xl border px-3.5 py-3 text-left transition-colors', cashDir === v ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/50')}>
                        <span className="block text-[15px] font-semibold">{l}</span>
                        <span className="block text-[12.5px] text-subtle">{h}</span>
                      </button>
                    ))}
                  </div>
                  {cashDir !== 'none' && (
                    <Field label={cashDir === 'paid' ? 'Quanto a Gimmy paga' : 'Quanto a Gimmy recebe'} className="mt-4 max-w-xs">
                      {(p) => <MoneyInput id={p.id} value={cash} onChange={setCash} invalid={!!err && !(cashValue > 0)} />}
                    </Field>
                  )}
                  <p className="mt-4 rounded-2xl bg-surface-2/70 px-3.5 py-2.5 text-[14px] text-muted">
                    A Gimmy entrega <b className="text-ink">{items(given.length)}</b>, recebe <b className="text-ink">{unitsTxt(receivedUnits)}</b>
                    {cashDir === 'none' ? ' e não há dinheiro na troca.' : <> e {cashDir === 'paid' ? 'paga' : 'recebe'} <b className="tabular text-ink">{money(cashValue || 0)}</b>.</>}
                  </p>
                  <div className="mt-5 grid gap-4 sm:grid-cols-[12rem_1fr]">
                    <DateField label="Data da troca" value={date} onChange={setDate} />
                    <Field label="Observação" optional>{(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="h-11" placeholder="Ex.: troca no encontro de sábado" />}</Field>
                  </div>
                </Panel>
              </>
            )}

            {step === 3 && (
              <Review preview={preview} loading={previewing} givenUnits={givenUnits} received={received} cashDir={cashDir} onEdit={(s) => (setErr(null), setStep(s))} />
            )}

            {err && <p role="alert" className="mt-4 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}

            <div className="mt-5 hidden items-center justify-between gap-3 lg:flex">
              {step > 0 ? <Button variant="ghost" onClick={() => (setErr(null), setStep(step - 1))} disabled={busy}><ArrowLeft className="size-4" /> Voltar</Button> : <span />}
              <Button size="lg" loading={busy} disabled={last && (previewing || !preview)} onClick={next}>
                {last ? 'Confirmar troca' : <>Continuar <ArrowRight className="size-4" /></>}
              </Button>
            </div>
          </section>

          <aside className="hidden lg:block">
            <div className="sticky top-6 rounded-[22px] border border-line-strong bg-bg-elevated p-5 shadow-pop">
              <h2 className="text-[16px] font-semibold">Resumo da troca</h2>
              <dl className="mt-3 text-[14px]">
                <Row label={<span className="inline-flex items-center gap-1.5"><ArrowUpRight aria-hidden className="size-3.5 text-warning" /> Sai do estoque</span>} value={items(given.length)} sub={`custo registrado ${money(live.given_cost)}`} />
                <Row label={<span className="inline-flex items-center gap-1.5"><ArrowDownLeft aria-hidden className="size-3.5 text-success" /> Entra no estoque</span>} value={unitsTxt(receivedUnits)} sub={listed ? `${listed} para anunciar` : undefined} />
                <Row label="Dinheiro" value={cashDir === 'none' ? 'sem dinheiro' : `${cashDir === 'paid' ? 'paga' : 'recebe'} ${money(cashValue || 0)}`} />
                <Row strong label="Custo do que entra" value={money(live.cost_basis)} />
                {live.realized_gain > 0 && <Row label="Ganho em dinheiro" value={money(live.realized_gain)} tone="success" />}
              </dl>
              <p className="mt-3 flex gap-2 text-[12.5px] text-subtle"><Info aria-hidden className="mt-0.5 size-3.5 shrink-0" /> Valores negociados não são lucro. O lucro aparece quando o item recebido for vendido.</p>
            </div>
          </aside>
        </div>
      </div>

      <div className="safe-bottom fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-2">
          {step > 0 && (
            <Button variant="ghost" onClick={() => (setErr(null), setStep(step - 1))} disabled={busy} aria-label="Voltar ao passo anterior" className="px-3"><ArrowLeft className="size-4" /></Button>
          )}
          <div className="min-w-0 flex-1 text-[12.5px] leading-tight text-subtle">
            <p className="truncate">Sai <b className="tabular text-ink">{given.length}</b> · Entra <b className="tabular text-ink">{receivedUnits}</b>{cashDir !== 'none' && <> · {cashDir === 'paid' ? 'paga' : 'recebe'} <b className="tabular text-ink">{money(cashValue || 0)}</b></>}</p>
            <p className="truncate">Custo do que entra: <b className="tabular text-ink">{money(live.cost_basis)}</b></p>
          </div>
          <Button loading={busy} disabled={last && (previewing || !preview)} onClick={next}>{last ? 'Confirmar' : 'Continuar'}</Button>
        </div>
      </div>
    </>
  )
}

function StepIntro({ children, tone }: { children: ReactNode; tone?: 'out' | 'in' }) {
  return (
    <p className="mb-4 flex gap-2 text-[14.5px] text-muted">
      {tone === 'out' && <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />}
      {tone === 'in' && <ArrowDownLeft aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />}
      <span>{children}</span>
    </p>
  )
}

// ---------------------------------------------------------------------
// Step 2: received items
// ---------------------------------------------------------------------
function Qty({ value, onChange, label }: { value: number; onChange(v: number): void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex h-11 items-stretch overflow-hidden rounded-2xl border border-line-strong">
      <button type="button" aria-label="Diminuir quantidade" disabled={value <= 1} onClick={() => onChange(Math.max(1, value - 1))} className="grid w-11 place-items-center text-muted hover:bg-surface-2 disabled:opacity-30"><Minus className="size-4" /></button>
      <span className="tabular grid min-w-10 flex-1 place-items-center border-x border-line-strong font-semibold" aria-live="polite">{value}</span>
      <button type="button" aria-label="Aumentar quantidade" disabled={value >= 100} onClick={() => onChange(Math.min(100, value + 1))} className="grid w-11 place-items-center text-muted hover:bg-surface-2 disabled:opacity-30"><Plus className="size-4" /></button>
    </div>
  )
}

function ReceivedCard({ r, facets, onChange, onRemove, invalid }: { r: Received; facets?: Facets; onChange(p: Partial<Received>): void; onRemove(): void; invalid: boolean }) {
  const sealed = isSealed(r)
  const editable = r.source === 'manual' || r.source === 'sealed_new'
  const name = nameOf(r)
  return (
    <li className="rounded-[20px] border border-line-strong bg-surface/85 p-4">
      <div className="flex items-start gap-3">
        <CardImage path={r.image} alt="" fit={sealed ? 'contain' : 'cover'} className="h-[4.2rem] w-12 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{name}</p>
          {r.sub && <p className="truncate text-[12.5px] text-muted">{r.sub}</p>}
          <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11.5px] font-semibold text-success">
            <ArrowDownLeft aria-hidden className="size-3" /> Entra como unidade nova
          </span>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remover ${name} da troca`} className="grid size-9 shrink-0 place-items-center rounded-xl text-subtle hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" /></button>
      </div>

      {r.source === 'sealed_new' && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nome do produto" className="sm:col-span-2">{(p) => <Input id={p.id} value={r.card.name} onChange={(e) => onChange({ card: { ...r.card, name: e.target.value } })} maxLength={160} invalid={invalid && !r.card.name.trim()} placeholder="Ex.: Blister Triplo 151" autoFocus />}</Field>
          <Field label="Categoria">
            {(p) => <Select id={p.id} value={r.category} onChange={(e) => onChange({ category: e.target.value as SealedCategory })}>{SEALED_CATEGORIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>}
          </Field>
          <Field label="Coleção" optional>{(p) => <Input id={p.id} value={r.card.collection} onChange={(e) => onChange({ card: { ...r.card, collection: e.target.value } })} maxLength={160} />}</Field>
          <div className="sm:col-span-2">
            <ChipGroup label="Idioma" size="sm" value={r.card.language} onChange={(v) => v && onChange({ card: { ...r.card, language: v } })} options={LANGUAGES.filter((l) => l.value !== 'OUTRO').map((l) => ({ value: l.value, label: <><Flag lang={l.value} /> {l.name}</> }))} />
          </div>
        </div>
      )}
      {r.source === 'manual' && (
        <div className="mt-4">
          <CardFields value={r.card} onChange={(card) => onChange({ card })} facets={facets} compact errors={{ name: invalid && !r.card.name.trim() ? 'Informe o nome da carta.' : undefined }} />
        </div>
      )}

      <div className={cx('mt-4 grid grid-cols-2 gap-3', sealed ? 'sm:grid-cols-[9rem_1fr]' : 'sm:grid-cols-[9rem_8rem_1fr]')}>
        <div>
          <p className="mb-2 text-sm font-medium" id={`${r.key}-q`}>Quantidade</p>
          <Qty value={r.qty} onChange={(qty) => onChange({ qty })} label={`Quantidade de ${name}`} />
        </div>
        {!sealed && (
          <Field label="Condição" hint={CONDITIONS.find((c) => c.value === r.condition)?.label}>
            {(p) => <Select id={p.id} value={r.condition} onChange={(e) => onChange({ condition: e.target.value as CardCondition })} aria-describedby={p.describedBy}>{CONDITIONS.map((c) => <option key={c.value} value={c.value} title={`${c.label} · ${c.hint}`}>{c.value}</option>)}</Select>}
          </Field>
        )}
        <Field label="Valor negociado (cada)" optional hint="Divide o custo entre os itens recebidos. Não é lucro." className="col-span-2 sm:col-span-1">
          {(p) => <MoneyInput id={p.id} value={r.value} onChange={(value) => onChange({ value })} aria-describedby={p.describedBy} />}
        </Field>
      </div>

      <div className="mt-4">
        <ListingOption
          compact
          value={r.listing}
          onChange={(listing) => onChange({ listing })}
          units={r.qty}
          cardId={r.cardId || undefined}
          conditions={sealed ? [] : [r.condition]}
          image={r.image ? (r.source === 'tcg' ? 'tcgdex' : 'own') : 'none'}
          invalid={invalid && r.listing.publish && !(moneyOf(r.listing.price || '') > 0)}
        />
      </div>
      {editable && !sealed && <p className="mt-2 text-[12.5px] text-subtle">Imagem e fotos podem ser adicionadas depois, no detalhe do item.</p>}
    </li>
  )
}

type AddMode = 'tcg' | 'catalog' | 'sealed' | 'manual'
const ADD_MODES: { value: AddMode; label: string; Icon: typeof Search }[] = [
  { value: 'tcg', label: 'Buscar carta (TCGdex)', Icon: Search },
  { value: 'catalog', label: 'Usar dados de uma carta já cadastrada', Icon: Sparkles },
  { value: 'sealed', label: 'Produto selado', Icon: PackageOpen },
  { value: 'manual', label: 'Carta sem TCGdex', Icon: PencilLine },
]

function AddReceived({ open: startOpen, facets, onAdd }: { open: boolean; facets?: Facets; onAdd(r: Received): void }) {
  const [open, setOpen] = useState(startOpen)
  const [mode, setMode] = useState<AddMode>('tcg')
  const [term, setTerm] = useState('')
  const [lang, setLang] = useTcgLang()
  useEffect(() => {
    if (startOpen) setOpen(true)
  }, [startOpen])
  const add = (r: Received) => {
    onAdd(r)
    setOpen(false)
    setTerm('')
  }

  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)} className="w-full sm:w-auto"><Plus className="size-4" /> Adicionar outro item recebido</Button>
    )

  return (
    <section aria-label="Adicionar item recebido" className="rounded-[22px] border border-dashed border-accent/50 bg-surface/70 p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-[15.5px] font-semibold">Adicionar item recebido</h3>
        {!startOpen && <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="grid size-9 place-items-center rounded-xl text-subtle hover:bg-surface-2"><X className="size-4" /></button>}
      </div>
      <div role="tablist" aria-label="Como encontrar o item" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ADD_MODES.map((m) => (
          <button key={m.value} type="button" role="tab" aria-selected={mode === m.value} onClick={() => setMode(m.value)} className={cx('flex min-h-14 items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px] leading-tight font-semibold transition-colors', mode === m.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
            <m.Icon aria-hidden className="size-4 shrink-0" /> {m.label}
          </button>
        ))}
      </div>

      {mode === 'tcg' && (
        <TcgFinder
          compact
          id="troca-tcg"
          label="Código ou nome da carta recebida"
          term={term}
          onTerm={setTerm}
          lang={lang}
          onLang={setLang}
          autoFocus
          onPick={(c, existing) => add(base({ source: 'tcg', tcg: c, cardId: existing?.id ?? '', name: c.name, sub: [c.set?.name, c.number, tcgLangMeta(c.lang).label].filter(Boolean).join(' · '), image: c.image }))}
          onManual={() => add(base({ source: 'manual', card: { ...emptyCard(), name: /\d/.test(term) ? '' : term.trim() } }))}
        />
      )}
      {mode === 'catalog' && <CatalogPick facets={facets} kind="card" onPick={(c) => add(base({ source: 'catalog', cardId: c.id, name: c.name, sub: [c.collection, c.card_number, c.language].filter(Boolean).join(' · '), image: catalogImage(c) }))} />}
      {mode === 'sealed' && (
        <>
          <CatalogPick facets={facets} kind="sealed" onPick={(c) => add(base({ source: 'sealed_catalog', cardId: c.id, name: c.name, sub: [sealedLabel(c.sealed_category), c.collection, c.language].filter(Boolean).join(' · '), image: catalogImage(c) }))} />
          <Button variant="outline" className="mt-3" onClick={() => add(base({ source: 'sealed_new', sub: 'Produto novo no sistema' }))}><Plus className="size-4" /> Produto selado ainda não cadastrado</Button>
        </>
      )}
      {mode === 'manual' && (
        <div>
          <p className="mb-3 text-[14px] text-muted">Para promoções, cartas comemorativas ou quando a TCGdex não encontra. Você preenche nome, coleção e idioma no item.</p>
          <Button onClick={() => add(base({ source: 'manual', sub: 'Cadastro manual' }))}><Plus className="size-4" /> Adicionar carta manual</Button>
        </div>
      )}
    </section>
  )
}

function CatalogPick({ facets, kind, onPick }: { facets?: Facets; kind: 'card' | 'sealed'; onPick(c: Facets['cards'][number]): void }) {
  const [q, setQ] = useState('')
  const term = q.trim().toLowerCase()
  const all = (facets?.cards ?? []).filter((c) => c.kind === kind)
  const list = all.filter((c) => !term || [c.name, c.pokemon, c.collection, c.card_number].some((s) => (s ?? '').toLowerCase().includes(term))).slice(0, 40)
  const id = `troca-cat-${kind}`
  return (
    <div>
      {kind === 'card' && (
        <p className="mb-3 flex gap-2 rounded-2xl bg-surface-2/70 px-3 py-2.5 text-[13.5px] text-muted">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" />
          <span>Reaproveita nome, coleção e imagem de uma carta que já existe no sistema. Uma <b className="text-ink">unidade nova</b> é criada; as que já estão no estoque continuam lá.</span>
        </p>
      )}
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
        <label htmlFor={id} className="sr-only">{kind === 'card' ? 'Buscar carta cadastrada' : 'Buscar produto selado cadastrado'}</label>
        <input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === 'card' ? 'Buscar carta cadastrada' : 'Buscar produto selado cadastrado'} className="h-11 w-full rounded-2xl border border-line-strong bg-surface pr-4 pl-10 text-[15px] placeholder:text-subtle focus:border-accent focus:outline-none" />
      </div>
      {!facets ? (
        <Skeleton className="mt-3 h-40" />
      ) : (
        <ul className="mt-3 max-h-72 overflow-y-auto rounded-2xl border border-line">
          {list.map((c) => (
            <li key={c.id} className="border-t border-line first:border-t-0">
              <button type="button" onClick={() => onPick(c)} className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-2">
                <CardImage path={catalogImage(c)} alt="" fit={kind === 'sealed' ? 'contain' : 'cover'} className="h-11 w-8 shrink-0 rounded" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{c.name}</span>
                  <span className="block truncate text-[12px] text-subtle">{kind === 'sealed' ? [sealedLabel(c.sealed_category), c.collection].filter(Boolean).join(' · ') : [c.collection, c.card_number].filter(Boolean).join(' · ') || 'Sem coleção'} · {c.language}</span>
                </span>
                <Plus aria-hidden className="size-4 shrink-0 text-accent-text" />
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-4 text-center text-[14px] text-muted">{all.length ? `Nada cadastrado com “${q.trim()}”.` : kind === 'card' ? 'Nenhuma carta cadastrada ainda.' : 'Nenhum produto selado cadastrado ainda.'}</li>}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
// Step 4: review
// ---------------------------------------------------------------------
function Review({ preview, loading, givenUnits, received, cashDir, onEdit }: {
  preview: TradePreview | null
  loading: boolean
  givenUnits: Unit[]
  received: Received[]
  cashDir: CashDir
  onEdit(step: number): void
}) {
  if (loading || !preview) return loading ? <Skeleton className="h-96 rounded-[22px]" /> : null
  const p = preview
  return (
    <div className="space-y-4">
      <ReviewBlock title="Saída" tone="out" sub={`${items(givenUnits.length)} ${givenUnits.length === 1 ? "sai" : "saem"} do estoque`} onEdit={() => onEdit(0)}>
        <ul className="divide-y divide-line">
          {givenUnits.map((u) => (
            <li key={u.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate text-[14px]"><b className="font-semibold">{u.card?.name}</b> <span className="text-subtle">· {refOf('unit', u.ref)}</span></span>
              <ConditionTag value={u.condition} />
              <span className="tabular w-28 shrink-0 text-right text-[13.5px]">custo {money(u.cost)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 border-t border-line pt-1 text-[14px]">
          <Row label="Custo registrado do que sai" value={money(p.given_cost)} />
          {p.given_value > 0 && <Row label="Valor negociado do que sai" value={money(p.given_value)} sub="só registro" />}
        </dl>
      </ReviewBlock>

      <ReviewBlock title="Entrada" tone="in" sub={p.received_units === 1 ? "1 unidade nova no estoque" : `${p.received_units} unidades novas no estoque`} onEdit={() => onEdit(1)}>
        <ul className="divide-y divide-line">
          {received.map((r, i) => {
            const start = received.slice(0, i).reduce((a, x) => a + x.qty, 0)
            const part = p.allocation.slice(start, start + r.qty)
            const sum = part.reduce((a, b) => a + b, 0)
            return (
              <li key={r.key} className="py-2.5 text-[14px]">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0"><b className="font-semibold">{r.qty}× {nameOf(r)}</b> <span className="text-subtle">· {isSealed(r) ? 'lacrado' : r.condition}{moneyOf(r.value || '0') > 0 && ` · negociado ${money(moneyOf(r.value))} cada`}</span></span>
                  <span className="tabular shrink-0 font-semibold">{money(sum)}{r.qty > 1 && <span className="font-normal text-subtle"> ({money(part[0] ?? 0)} cada)</span>}</span>
                </div>
                <p className="mt-0.5 text-[12.5px] text-subtle">
                  custo atribuído · {r.listing.publish ? <span className="font-semibold text-accent-text">anúncio por {money(moneyOf(r.listing.price))} cada</span> : 'só estoque, sem anúncio'}
                </p>
              </li>
            )
          })}
        </ul>
      </ReviewBlock>

      <ReviewBlock title="Acerto" sub={cashDir === 'none' ? 'sem dinheiro' : cashDir === 'paid' ? `a Gimmy paga ${money(p.cash_paid)}` : `a Gimmy recebe ${money(p.cash_received)}`} onEdit={() => onEdit(2)}>
        <dl className="text-[14px]">
          <Row label="Custo registrado do que sai" value={money(p.given_cost)} />
          {p.cash_paid > 0 && <Row sign="+" label="Dinheiro que a Gimmy paga" value={money(p.cash_paid)} />}
          {p.cash_received > 0 && <Row sign="−" label="Dinheiro que a Gimmy recebe" value={money(p.cash_received)} />}
          <Row strong label="Custo atribuído ao que entra" value={money(p.cost_basis)} />
          {p.realized_gain > 0 && <Row label="Ganho realizado em dinheiro" value={money(p.realized_gain)} tone="success" sub="o dinheiro recebido passou do custo do que saiu" />}
        </dl>
        <div className="mt-3 space-y-1.5 rounded-2xl bg-surface-2/70 px-3.5 py-3 text-[13px] text-muted">
          <p>
            <b className="text-ink">Como o custo é calculado:</b> o que entra herda o custo registrado do que saiu
            {p.cash_paid > 0 && ', mais o dinheiro pago'}
            {p.cash_received > 0 && ', menos o dinheiro recebido'}. Esse total é dividido entre os itens recebidos na proporção do valor negociado de cada um (partes iguais quando nenhum valor foi informado).
          </p>
          <p>Valores negociados não viram lucro. O lucro aparece quando um item recebido for vendido{p.realized_gain > 0 ? ', e agora só o dinheiro recebido acima do custo conta como ganho' : ''}.</p>
        </div>
      </ReviewBlock>
    </div>
  )
}

function ReviewBlock({ title, sub, tone, onEdit, children }: { title: string; sub: string; tone?: 'out' | 'in'; onEdit(): void; children: ReactNode }) {
  return (
    <section className="rounded-[22px] border border-line bg-surface/85 p-4 shadow-soft sm:p-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="flex min-w-0 items-center gap-2 text-[16px] font-semibold">
          {tone === 'out' && <ArrowUpRight aria-hidden className="size-4 shrink-0 text-warning" />}
          {tone === 'in' && <ArrowDownLeft aria-hidden className="size-4 shrink-0 text-success" />}
          {title} <span className="truncate text-[13px] font-normal text-subtle">{sub}</span>
        </h3>
        <button type="button" onClick={onEdit} className="shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold text-accent-text hover:bg-accent-soft">Editar</button>
      </div>
      {children}
    </section>
  )
}
