/**
 * Entrada rápida (V8): register a card bought at a fair in a few seconds.
 * Code → TCGdex results → pick the exact version → condition → cost → quantity → confirm.
 * Date and admin are recorded by the server. Nothing is chosen automatically.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeftRight, Check, ChevronLeft, Coins, Minus, PackagePlus, PencilLine, Plus, RefreshCw, Search, ShoppingCart, WifiOff, X } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, PhotoInput } from '@/components/cards/CardVisuals'
import { Flag } from '@/components/cards/Flag'
import { GivenPicker } from '@/components/forms/GivenPicker'
import { MoneyInput, moneyOf, useClientKey } from '@/components/forms/OpForms'
import { useQuery } from '@/hooks/useQuery'
import { Button, ButtonLink, ChipGroup, cx, Field, Input, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { CONDITIONS, LANGUAGES, money } from '@/lib/format'
import { round2, tradeMath } from '@/lib/inventory'
import { pokemonOf, searchCards, snapshotOf, TCG_LANGS, tcgLangMeta, TcgError, type TcgCard, type TcgLang, type TcgSearch } from '@/lib/tcgdex'
import type { CardCondition, CardLanguage } from '@/lib/types'
import { useUploadCatalog } from './CardPanels'

const LANG_KEY = 'gimmy-quick-lang'
const DEBOUNCE_MS = 450

type Found = { id: string; available: number }

function useTcgSearch(term: string, lang: TcgLang) {
  const [state, setState] = useState<{ loading: boolean; result: TcgSearch | null; error: TcgError | null }>({ loading: false, result: null, error: null })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    const t = term.trim()
    if (t.length < 1) return setState({ loading: false, result: null, error: null })
    const ctl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: null }))
    const timer = setTimeout(() => {
      searchCards(t, lang, ctl.signal)
        .then((result) => setState({ loading: false, result, error: null }))
        .catch((e: unknown) => {
          if (e instanceof TcgError && e.code === 'aborted') return
          setState({ loading: false, result: null, error: e instanceof TcgError ? e : new TcgError('server', 'Falha na busca.') })
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [term, lang, nonce])
  return { ...state, retry: () => setNonce((n) => n + 1) }
}

interface Row {
  condition: CardCondition
  cost: string
}

export default function QuickEntry() {
  const toast = useToast()
  const [params] = useSearchParams()
  const [lang, setLang] = useState<TcgLang>(() => {
    try {
      return (localStorage.getItem(LANG_KEY) as TcgLang) || 'pt'
    } catch {
      return 'pt'
    }
  })
  const [term, setTerm] = useState(params.get('codigo') ?? '')
  const [picked, setPicked] = useState<TcgCard | null>(null)
  const [manual, setManual] = useState(false)
  const search = useTcgSearch(picked || manual ? '' : term, lang)
  const [found, setFound] = useState<Map<string, Found>>(new Map())
  const [last, setLast] = useState<{ id: string; name: string; n: number; total: number; trade?: boolean } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      /* ignore */
    }
  }, [lang])

  // "already in stock?" for the visible results (registered cards never need the API again)
  const ids = useMemo(() => (search.result?.cards ?? []).map((c) => c.id), [search.result])
  useEffect(() => {
    if (!ids.length) return
    let live = true
    api.findApiCards(ids).then((rows) => {
      if (!live) return
      setFound(new Map(rows.filter((r) => r.api_lang === lang).map((r) => [r.api_id, { id: r.id, available: r.available }])))
    }).catch(() => {})
    return () => {
      live = false
    }
  }, [ids, lang])

  const reset = (keepLang = true) => {
    setPicked(null)
    setManual(false)
    setTerm('')
    if (!keepLang) setLang('pt')
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const otherLangs = TCG_LANGS.filter((l) => l.value !== lang)

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="t-eyebrow">Feiras e eventos</p>
          <h1 className="mt-1 text-[clamp(1.6rem,calc(1.2rem+1.2vw),2.2rem)] leading-tight font-bold">Entrada rápida</h1>
          <p className="mt-1 text-[15px] text-muted">Código da carta, condição, custo e quantidade. A data e o seu nome entram sozinhos.</p>
        </div>
        <div className="flex gap-2">
          <ButtonLink to="/estoque/selado/novo" variant="outline" size="sm" icon={<PackagePlus className="size-4" />}>Selado</ButtonLink>
        </div>
      </header>

      <AnimatePresence initial={false}>
        {last && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-success/30 bg-success-soft px-4 py-3 text-[14px]">
            <Check aria-hidden className="size-5 text-success" />
            <span className="min-w-0 flex-1">
              <b>{last.name}</b>: {last.n} {last.n === 1 ? 'unidade' : 'unidades'} {last.trade ? (last.n === 1 ? 'recebida em troca' : 'recebidas em troca') : last.n === 1 ? 'cadastrada' : 'cadastradas'} ({last.trade ? 'custo ' : ''}{money(last.total)}).
            </span>
            <Link to={`/estoque/${last.id}`} className="font-semibold text-accent-text hover:underline">Adicionar fotos</Link>
            <button type="button" onClick={() => setLast(null)} aria-label="Fechar aviso" className="grid size-8 place-items-center rounded-full hover:bg-surface-2"><X className="size-4" /></button>
          </motion.div>
        )}
      </AnimatePresence>

      {!picked && !manual && (
        <section aria-label="Buscar carta" className="rounded-[24px] border border-line-strong bg-surface/85 p-4 sm:p-5">
          <label htmlFor="qe-code" className="mb-2 block text-[15px] font-semibold">Código da carta</label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-subtle" />
            <input
              ref={inputRef}
              id="qe-code"
              type="search"
              inputMode="text"
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
              autoFocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Ex.: 025/165, sv03.5-151 ou Pikachu"
              aria-describedby="qe-code-hint"
              className="h-14 w-full rounded-2xl border border-line-strong bg-bg pr-4 pl-12 text-[17px] placeholder:text-subtle focus:border-accent focus:outline-none"
            />
          </div>
          <p id="qe-code-hint" className="mt-2 text-[13px] text-subtle">Número com o total da coleção (025/165) encontra mais rápido. Só o número repete em várias coleções.</p>
          <div role="radiogroup" aria-label="Idioma da busca" className="mt-4 flex gap-2">
            {TCG_LANGS.map((l) => (
              <button key={l.value} type="button" role="radio" aria-checked={lang === l.value} onClick={() => setLang(l.value)} className={cx('flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border text-[14.5px] font-semibold transition-colors', lang === l.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
                <Flag lang={l.card} /> {l.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {!picked && !manual && term.trim() && (
        <section aria-label="Resultados" aria-live="polite" aria-busy={search.loading} className="mt-4">
          {search.loading && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[5/8] rounded-2xl" />)}</div>
          )}
          {!search.loading && search.error && (
            <div className="rounded-2xl border border-line-strong p-5 text-center">
              <WifiOff aria-hidden className="mx-auto size-6 text-subtle" />
              <p className="mt-2 font-semibold">{search.error.message}</p>
              <p className="mt-1 text-[14px] text-muted">Nada foi registrado. Você pode tentar de novo ou cadastrar sem a TCGdex.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={search.retry}><RefreshCw className="size-4" /> Tentar de novo</Button>
                <Button variant="ghost" onClick={() => setManual(true)}><PencilLine className="size-4" /> Cadastro manual</Button>
              </div>
            </div>
          )}
          {!search.loading && !search.error && search.result && (
            search.result.cards.length === 0 ? (
              <div className="rounded-2xl border border-line-strong p-5 text-center">
                <p className="font-semibold">Nenhuma carta em {tcgLangMeta(lang).label.toLowerCase()} com “{term.trim()}”.</p>
                <p className="mt-1 text-[14px] text-muted">A carta pode não existir nesse idioma na TCGdex. Promoções e cartas comemorativas também podem faltar.</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {otherLangs.map((l) => <Button key={l.value} variant="outline" onClick={() => setLang(l.value)}>Buscar em {l.label.toLowerCase()}</Button>)}
                  <Button onClick={() => setManual(true)}><PencilLine className="size-4" /> Cadastro manual</Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mb-3 text-[14px] text-muted">
                  {search.result.cards.length === 1 ? 'Um resultado. Confira antes de seguir.' : `${search.result.total} resultados${search.result.total > search.result.cards.length ? ` (mostrando ${search.result.cards.length})` : ''}. Escolha a versão certa.`}
                  {search.result.total > 12 && search.result.query.kind === 'number' && !search.result.query.setSize && ' Para filtrar, digite com o total da coleção: 25/102.'}
                </p>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {search.result.cards.map((c) => {
                    const f = found.get(c.id)
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => setPicked(c)} className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-left transition-[border-color,transform] hover:border-accent active:scale-[.98]">
                          <CardImage path={c.image} alt={`${c.name}, ${c.set?.name ?? ''}`} className="aspect-[5/7] w-full" />
                          <span className="flex flex-1 flex-col gap-0.5 p-2.5">
                            <span className="line-clamp-2 text-[14px] leading-snug font-semibold">{c.name}</span>
                            <span className="truncate text-[12.5px] text-muted">{c.set?.name ?? 'Coleção desconhecida'}</span>
                            <span className="mt-auto flex items-center justify-between gap-1 pt-1 text-[12px] text-subtle">
                              <span className="tabular">{c.number}</span>
                              <span className="inline-flex items-center gap-1"><Flag lang={tcgLangMeta(c.lang).card} /> {tcgLangMeta(c.lang).short}</span>
                            </span>
                            {!c.image && <span className="text-[11.5px] text-subtle">sem imagem na TCGdex</span>}
                            {f && <span className="mt-1 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11.5px] font-semibold text-accent-text">No estoque: {f.available}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-4 text-center text-[13.5px] text-muted">
                  Não achou? {otherLangs.map((l, i) => <span key={l.value}>{i > 0 && ' · '}<button type="button" onClick={() => setLang(l.value)} className="font-semibold text-accent-text hover:underline">buscar em {l.label.toLowerCase()}</button></span>)} · <button type="button" onClick={() => setManual(true)} className="font-semibold text-accent-text hover:underline">cadastro manual</button>
                </p>
              </>
            )
          )}
        </section>
      )}

      {(picked || manual) && (
        <EntryForm
          key={picked?.id ?? 'manual'}
          card={picked}
          lang={lang}
          term={term}
          existing={picked ? found.get(picked.id) : undefined}
          onBack={() => (setPicked(null), setManual(false))}
          onDone={(r) => {
            setLast(r)
            toast({ kind: 'success', title: r.trade ? 'Troca registrada' : 'Entrada registrada', body: `${r.name} · ${r.n} ${r.n === 1 ? 'unidade' : 'unidades'}` })
            reset()
          }}
        />
      )}
    </div>
  )
}

function Stepper({ value, onChange, min = 1, max = 50, label }: { value: number; onChange(v: number): void; min?: number; max?: number; label: string }) {
  return (
    <div>
      <p id="qe-qty" className="mb-2 text-sm font-medium">{label}</p>
      <div role="group" aria-labelledby="qe-qty" className="flex h-12 w-full max-w-[12rem] items-stretch overflow-hidden rounded-2xl border border-line-strong">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Diminuir quantidade" className="grid w-12 place-items-center text-muted hover:bg-surface-2 disabled:opacity-30"><Minus className="size-4" /></button>
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label="Quantidade"
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value.replace(/\D/g, ''))
            onChange(Math.min(max, Math.max(min, n || min)))
          }}
          className="tabular w-full min-w-0 border-x border-line-strong bg-transparent text-center text-[17px] font-semibold focus:outline-none"
        />
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Aumentar quantidade" className="grid w-12 place-items-center text-muted hover:bg-surface-2 disabled:opacity-30"><Plus className="size-4" /></button>
      </div>
    </div>
  )
}

type Mode = 'purchase' | 'trade' | 'trade_cash'
const MODES: { value: Mode; label: string; hint: string; Icon: typeof ShoppingCart }[] = [
  { value: 'purchase', label: 'Compra', hint: 'Pagou em dinheiro', Icon: ShoppingCart },
  { value: 'trade', label: 'Troca', hint: 'Só itens', Icon: ArrowLeftRight },
  { value: 'trade_cash', label: 'Troca + dinheiro', hint: 'Itens e diferença', Icon: Coins },
]

function EntryForm({ card, lang, term, existing, onBack, onDone }: { card: TcgCard | null; lang: TcgLang; term: string; existing?: Found; onBack(): void; onDone(r: { id: string; name: string; n: number; total: number; trade?: boolean }): void }) {
  const [key, newKey] = useClientKey()
  const [mode, setMode] = useState<Mode>('purchase')
  const trade = mode !== 'purchase'
  // trade: what the Gimmy hands over, negotiated values and the cash difference (no default direction)
  const pool = useQuery('trade:pool', () => api.unitPicker(''), { enabled: trade, live: { topic: 'any' } })
  const [given, setGiven] = useState<string[]>([])
  const [received, setReceived] = useState('')
  const [givenValue, setGivenValue] = useState('')
  const [cashDir, setCashDir] = useState<'paid' | 'received' | null>(null)
  const [cash, setCash] = useState('')
  const uploadCatalog = useUploadCatalog()
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [cost, setCost] = useState('')
  const [qty, setQty] = useState(1)
  const [individual, setIndividual] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // manual registration (no API match)
  const [name, setName] = useState(card ? '' : /\d/.test(term) ? '' : term.trim())
  const [collection, setCollection] = useState('')
  const [number, setNumber] = useState(card ? '' : (term.match(/\d+[a-z]?\s*\/\s*\d+|\b\d{1,4}\b/i)?.[0] ?? ''))
  const [language, setLanguage] = useState<CardLanguage>(tcgLangMeta(lang).card)
  const [photo, setPhoto] = useState<File | null>(null)
  const costRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (individual) setRows((r) => Array.from({ length: qty }, (_, i) => r[i] ?? { condition, cost }))
  }, [individual, qty, condition, cost])

  const units = individual ? rows.map((r) => ({ condition: r.condition, cost: moneyOf(r.cost || '') })) : Array.from({ length: qty }, () => ({ condition, cost: moneyOf(cost || '') }))
  const total = round2(units.reduce((a, u) => a + (Number.isFinite(u.cost) ? u.cost : 0), 0))
  const title = card ? card.name : name.trim() || 'Carta sem cadastro na TCGdex'
  const pickable = pool.data ?? []
  const givenUnits = pickable.filter((u) => given.includes(u.id))
  const cashValue = mode === 'trade_cash' ? moneyOf(cash || '0') : 0
  const perUnitValue = moneyOf(received || '0') || 0
  // same rule as the trade form (server recomputes it): basis = book cost given + cash paid − cash received
  const tm = tradeMath(givenUnits.map((u) => u.cost), cashDir === 'paid' ? cashValue || 0 : 0, cashDir === 'received' ? cashValue || 0 : 0, Array(qty).fill(perUnitValue))

  const cardInput = () =>
    card
      ? existing
        ? { card_id: existing.id }
        : {
            card: {
              name: card.name,
              pokemon: pokemonOf(card),
              collection: card.set?.name ?? '',
              card_number: card.number,
              language: tcgLangMeta(card.lang).card,
              api_id: card.id,
              api_lang: card.lang,
              api_image: card.image,
              api_snapshot: snapshotOf(card),
            },
          }
      : null

  const submitTrade = async () => {
    setErr(null)
    if (!card && !name.trim()) return setErr('Informe o nome da carta.')
    if (!given.length) return setErr('Marque o que a Gimmy entregou nesta troca.')
    if (received && !Number.isFinite(moneyOf(received))) return setErr('Confira o valor negociado da carta recebida.')
    if (mode === 'trade_cash') {
      if (!cashDir) return setErr('Diga quem pagou a diferença: a Gimmy pagou ou a Gimmy recebeu.')
      if (!Number.isFinite(cashValue) || cashValue <= 0) return setErr('Informe o valor da diferença em dinheiro.')
    }
    setBusy(true)
    try {
      const front = !card && photo ? await uploadCatalog(photo) : null
      const base = cardInput() ?? { card: { name: name.trim(), collection: collection.trim(), card_number: number.trim(), language, front_path: front } }
      // one received line per condition (the same API card is reused by the server, never duplicated)
      const lines = individual && card ? rows.map((r) => ({ condition: r.condition, qty: 1 })) : [{ condition, qty }]
      await api.registerTrade({
        client_key: key,
        description: 'Entrada rápida por troca',
        given_unit_ids: given,
        given_value: moneyOf(givenValue || '0') || 0,
        cash_paid: cashDir === 'paid' ? cashValue : 0,
        cash_received: cashDir === 'received' ? cashValue : 0,
        received: lines.map((l) => ({ ...base, condition: l.condition, qty: l.qty, assigned_value: perUnitValue })),
      })
      const id = existing?.id ?? (card ? (await api.findApiCards([card.id])).find((r) => r.api_lang === card.lang)?.id : undefined)
      newKey()
      setGiven([])
      onDone({ id: id ?? '', name: title, n: qty, total: tm.cost_basis, trade: true })
    } catch (e) {
      setErr(errorMessage(e))
      void pool.reload()
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    setErr(null)
    if (!card && !name.trim()) return setErr('Informe o nome da carta.')
    if (units.some((u) => !Number.isFinite(u.cost) || u.cost < 0)) {
      costRef.current?.querySelector('input')?.focus()
      return setErr('Informe o custo de aquisição (use 0 se foi brinde).')
    }
    setBusy(true)
    try {
      const front = !card && photo ? await uploadCatalog(photo) : null
      const item = cardInput() ?? { card: { name: name.trim(), collection: collection.trim(), card_number: number.trim(), language, front_path: front } }
      await api.registerAcquisition({ kind: 'purchase', client_key: key, occurred_on: '', description: 'Entrada rápida', items: [{ ...item, units }] })
      // the purchase is confirmed by the server: find the card id for the "add photos" link
      const id = existing?.id ?? (card ? (await api.findApiCards([card.id])).find((r) => r.api_lang === card.lang)?.id : undefined)
      newKey()
      onDone({ id: id ?? '', name: title, n: units.length, total })
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Conferir e cadastrar" className="pb-28 lg:pb-0">
      <button type="button" onClick={onBack} className="mb-3 inline-flex h-10 items-center gap-1 rounded-xl pr-3 text-[14px] font-semibold text-muted hover:text-ink">
        <ChevronLeft className="size-4" /> Voltar aos resultados
      </button>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,12rem)_1fr]">
        <div className="mx-auto w-full max-w-[14rem] sm:max-w-none">
          {card ? (
            <CardImage path={card.image} alt={`${card.name}, ${card.set?.name ?? ''}`} variant="full" eager className="aspect-[5/7] w-full rounded-[16px] border border-line" />
          ) : (
            <PhotoInput label="Imagem de catálogo (opcional)" current={null} onFile={setPhoto} />
          )}
        </div>
        <div className="min-w-0 space-y-5">
          {card ? (
            <div>
              <p className="t-eyebrow">Confira a carta</p>
              <h2 className="mt-1 text-[22px] leading-tight font-bold">{card.name}</h2>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
                <div><dt className="text-subtle">Coleção</dt><dd className="font-medium">{card.set?.name ?? '—'}</dd></div>
                <div><dt className="text-subtle">Número</dt><dd className="tabular font-medium">{card.number}</dd></div>
                <div><dt className="text-subtle">Idioma</dt><dd className="inline-flex items-center gap-1.5 font-medium"><Flag lang={tcgLangMeta(card.lang).card} /> {tcgLangMeta(card.lang).label}</dd></div>
                <div><dt className="text-subtle">Código TCGdex</dt><dd className="font-medium break-all">{card.id}</dd></div>
              </dl>
              {!card.image && <p className="mt-2 text-[13px] text-subtle">A TCGdex não tem imagem desta carta. Dá para enviar uma depois, no detalhe do item.</p>}
              {existing && <p className="mt-2 rounded-xl bg-accent-soft px-3 py-2 text-[13.5px] text-accent-text">Esta carta já está cadastrada ({existing.available} {existing.available === 1 ? 'disponível' : 'disponíveis'}). As novas unidades entram no mesmo cadastro.</p>}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <p className="text-[14px] text-muted sm:col-span-2">Cadastro sem a TCGdex: para promoções, cartas comemorativas ou quando a busca não encontra.</p>
              <Field label="Nome da carta" className="sm:col-span-2">{(p) => <Input id={p.id} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="Ex.: Pikachu (Promo 30 anos)" autoFocus />}</Field>
              <Field label="Coleção" optional>{(p) => <Input id={p.id} value={collection} onChange={(e) => setCollection(e.target.value)} maxLength={160} />}</Field>
              <Field label="Número" optional>{(p) => <Input id={p.id} value={number} onChange={(e) => setNumber(e.target.value)} maxLength={24} autoCapitalize="off" />}</Field>
              <div className="sm:col-span-2">
                <ChipGroup label="Idioma" size="sm" value={language} onChange={(v) => v && setLanguage(v)} options={LANGUAGES.filter((l) => l.value !== 'OUTRO').map((l) => ({ value: l.value, label: <><Flag lang={l.value} /> {l.name}</> }))} />
              </div>
            </div>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Condição</legend>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {CONDITIONS.map((c) => (
                <label key={c.value} title={c.hint} className={cx('flex h-14 cursor-pointer flex-col items-center justify-center rounded-xl border text-center transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring', condition === c.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
                  <input type="radio" name="qe-cond" value={c.value} checked={condition === c.value} onChange={() => setCondition(c.value)} className="sr-only" />
                  <span className="text-[16px] font-bold">{c.value}</span>
                  <span className="text-[11px] leading-tight">{c.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Como a carta foi adquirida?</legend>
            <div className="grid grid-cols-3 gap-2">
              {MODES.map((m) => (
                <label key={m.value} className={cx('flex min-h-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2 text-center transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring', mode === m.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
                  <input type="radio" name="qe-mode" value={m.value} checked={mode === m.value} onChange={() => (setMode(m.value), setErr(null))} className="sr-only" />
                  <m.Icon aria-hidden className="size-[18px]" />
                  <span className="text-[14px] leading-tight font-bold">{m.label}</span>
                  <span className="text-[11px] leading-tight">{m.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {!trade && (
              <div ref={costRef}>
                <Field label={individual ? 'Custo padrão (por unidade)' : 'Custo de aquisição (por unidade)'}>{(p) => <MoneyInput id={p.id} value={cost} onChange={setCost} className="[&_input]:h-12 [&_input]:text-[17px]" />}</Field>
              </div>
            )}
            <Stepper label="Quantidade" value={qty} onChange={setQty} />
          </div>

          {trade && (
            <div className="space-y-4 rounded-2xl border border-line-strong p-4">
              <div>
                <p className="mb-2 text-sm font-medium">O que a Gimmy entregou <span className="font-normal text-subtle">({given.length} {given.length === 1 ? 'item' : 'itens'})</span></p>
                <GivenPicker id="qe-given" units={pickable} loading={pool.loading && !pool.data} value={given} onChange={setGiven} maxHeight="max-h-64" />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Valor negociado da carta recebida (cada)" optional hint="Divide o custo quando entram várias unidades. Não é lucro.">
                  {(p) => <MoneyInput id={p.id} value={received} onChange={setReceived} aria-describedby={p.describedBy} />}
                </Field>
                <Field label="Valor negociado do que saiu" optional hint="Só registro da negociação.">
                  {(p) => <MoneyInput id={p.id} value={givenValue} onChange={setGivenValue} aria-describedby={p.describedBy} />}
                </Field>
              </div>
              {mode === 'trade_cash' && (
                <div>
                  <p id="qe-cash" className="mb-2 text-sm font-medium">Quem pagou a diferença?</p>
                  <div role="radiogroup" aria-labelledby="qe-cash" className="grid grid-cols-2 gap-2">
                    {([['paid', 'A Gimmy pagou'], ['received', 'A Gimmy recebeu']] as const).map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={cashDir === v} onClick={() => setCashDir(v)} className={cx('h-12 rounded-xl border text-[14.5px] font-semibold', cashDir === v ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>{l}</button>
                    ))}
                  </div>
                  {cashDir && <Field label={cashDir === 'paid' ? 'Valor pago' : 'Valor recebido'} className="mt-3 max-w-xs">{(p) => <MoneyInput id={p.id} value={cash} onChange={setCash} />}</Field>}
                </div>
              )}
              <dl className="rounded-xl bg-surface-2/70 px-3 py-2.5 text-[13.5px]">
                <div className="flex justify-between gap-3"><dt className="text-muted">Custo registrado do que saiu</dt><dd className="tabular">{money(tm.given_cost)}</dd></div>
                {mode === 'trade_cash' && cashDir && <div className="flex justify-between gap-3"><dt className="text-muted">{cashDir === 'paid' ? '+ dinheiro pago' : '− dinheiro recebido'}</dt><dd className="tabular">{money(cashValue || 0)}</dd></div>}
                <div className="mt-1 flex justify-between gap-3 border-t border-line pt-1 font-semibold"><dt>Custo da carta recebida</dt><dd className="tabular">{money(tm.cost_basis)}{qty > 1 && <span className="font-normal text-subtle"> ({money(tm.allocation[0] ?? 0)} cada)</span>}</dd></div>
                {tm.realized_gain > 0 && <div className="flex justify-between gap-3 text-success"><dt>Ganho em dinheiro</dt><dd className="tabular">{money(tm.realized_gain)}</dd></div>}
              </dl>
              <p className="text-[12.5px] text-subtle">Mesma regra da tela de troca. Recebeu mais de um modelo? Use a <Link to="/aquisicoes/troca" className="font-semibold text-accent-text hover:underline">troca completa</Link>.</p>
            </div>
          )}

          {qty > 1 && (!trade || card) && (
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-line p-3 text-[14.5px]">
              <input type="checkbox" checked={individual} onChange={(e) => setIndividual(e.target.checked)} className="size-5 accent-[var(--accent)]" />
              {trade ? 'Condições diferentes por unidade' : 'Custos ou condições diferentes por unidade'}
            </label>
          )}
          {individual && (
            <ol className="space-y-2">
              {rows.map((r, i) => (
                <li key={i} className="grid grid-cols-[2.5rem_6rem_1fr] items-center gap-2">
                  <span className="tabular text-[13px] font-semibold text-subtle">#{i + 1}</span>
                  <select aria-label={`Condição da unidade ${i + 1}`} value={r.condition} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, condition: e.target.value as CardCondition } : x)))} className="h-11 rounded-xl border border-line-strong bg-surface px-2 text-[15px]">
                    {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.value}</option>)}
                  </select>
                  {!trade && <MoneyInput aria-label={`Custo da unidade ${i + 1}`} value={r.cost} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, cost: v } : x)))} />}
                </li>
              ))}
            </ol>
          )}

          {err && <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
          <p className="text-[13px] text-subtle">Fotos da frente e do verso podem ser adicionadas depois, no detalhe do item. O preço de venda não é pedido aqui.</p>
        </div>
      </div>

      <div className="safe-bottom fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur lg:static lg:mt-6 lg:rounded-2xl lg:border lg:bg-surface/85">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="tabular text-[17px] font-bold">{money(trade ? tm.cost_basis : total)}</p>
            <p className="text-[12.5px] text-subtle">
              {trade ? `entram ${qty} · saem ${given.length}${mode === 'trade_cash' && cashDir ? (cashDir === 'paid' ? ' · Gimmy pagou' : ' · Gimmy recebeu') : ''}` : `${units.length} ${units.length === 1 ? 'unidade' : 'unidades'} · compra de hoje`}
            </p>
          </div>
          <Button size="lg" loading={busy} onClick={trade ? submitTrade : submit}>{trade ? 'Registrar troca' : 'Cadastrar'}</Button>
        </div>
      </div>
    </section>
  )
}
