/** Register sealed products (V8): bought, or stock that already existed. Trades use the trade form. */
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeftRight } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, PhotoInput } from '@/components/cards/CardVisuals'
import { Flag } from '@/components/cards/Flag'
import { DateField, Done, MoneyInput, moneyOf, Summary, useClientKey } from '@/components/forms/OpForms'
import { emptyListing, listingError, listingPayload, ListingOption, type ListingDraft } from '@/components/forms/ListingOption'
import { Row } from '@/components/layout/Bits'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Button, ChipGroup, cx, Field, Input, Select, Textarea } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { catalogImage, LANGUAGES, money, SEALED_CATEGORIES, sealedLabel } from '@/lib/format'
import { round2, splitAmount, todaySP } from '@/lib/inventory'
import type { CardLanguage, SealedCategory } from '@/lib/types'
import { useUploadCatalog } from './CardPanels'

export default function SealedNew() {
  const toast = useToast()
  const [params] = useSearchParams()
  const facets = useQuery('facets', api.facets)
  const upload = useUploadCatalog()
  const [key, newKey] = useClientKey()
  const [existingId, setExistingId] = useState(params.get('produto') ?? '')
  const [name, setName] = useState('')
  const [category, setCategory] = useState<SealedCategory>('etb')
  const [language, setLanguage] = useState<CardLanguage>('BR')
  const [collection, setCollection] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [qty, setQty] = useState('1')
  const [cost, setCost] = useState('')
  const [basis, setBasis] = useState<'unit' | 'total'>('unit')
  const [kind, setKind] = useState<'purchase' | 'manual'>('purchase')
  const [date, setDate] = useState(todaySP())
  const [description, setDescription] = useState('')
  const [notes, setNotes] = useState('')
  const [listing, setListing] = useState<ListingDraft>(() => emptyListing())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; n: number; total: number; listed: boolean } | null>(null)

  const products = (facets.data?.cards ?? []).filter((c) => c.kind === 'sealed')
  const existing = products.find((c) => c.id === existingId)
  const n = Number(qty)
  const c = moneyOf(cost || '')
  const costs = Number.isInteger(n) && n >= 1 && Number.isFinite(c) ? (basis === 'total' ? splitAmount(c, Array(n).fill(1)) : Array(n).fill(c)) : []
  const total = round2(costs.reduce((a, b) => a + b, 0))

  const save = async () => {
    setErr(null)
    if (!existing && !name.trim()) return setErr('Informe o nome do produto.')
    if (!Number.isInteger(n) || n < 1 || n > 200) return setErr('Quantidade entre 1 e 200.')
    if (!Number.isFinite(c) || c < 0) return setErr('Informe o custo de aquisição.')
    const lErr = listingError(listing)
    if (lErr) return setErr(lErr)
    setBusy(true)
    try {
      const front = !existing && photo ? await upload(photo) : null
      const id = await api.registerAcquisition({
        kind, client_key: key, occurred_on: date, description: description.trim(),
        items: [{
          ...(existing ? { card_id: existing.id } : { card: { kind: 'sealed', sealed_category: category, name: name.trim(), language, collection: collection.trim(), notes: notes.trim(), front_path: front } }),
          units: costs.map((x) => ({ cost: x })),
          listing: listingPayload(listing),
        }],
      })
      setDone({ id, n, total, listed: listing.publish })
      toast({ kind: 'success', title: listing.publish ? 'Produto registrado e anunciado' : 'Produto selado registrado' })
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (done)
    return (
      <Done pose="collector" title="Produto registrado" actions={[{ to: `/aquisicoes/${done.id}`, label: kind === 'purchase' ? 'Ver compra' : 'Ver entrada', primary: true }, done.listed ? { to: '/anuncios', label: 'Ver anúncios' } : { to: '/estoque?tipo=sealed', label: 'Ver selados no estoque' }]}>
        <p className="tabular">{done.n} {done.n === 1 ? 'unidade lacrada entrou' : 'unidades lacradas entraram'} no estoque · {money(done.total)}{done.listed ? ' · anúncio publicado' : ''}.</p>
        <button type="button" onClick={() => (setDone(null), setName(''), setPhoto(null), setQty('1'), setCost(''), setDescription(''), setNotes(''), setListing(emptyListing()), newKey())} className="mt-3 font-semibold text-accent-text hover:underline">Registrar outro produto</button>
      </Done>
    )

  return (
    <>
      <PageTitle title="Produto selado">ETB, booster box, blister e outros produtos lacrados. Cada unidade fica com o seu custo. Recebeu em troca? Use <Link to="/aquisicoes/troca" className="font-semibold text-accent-text hover:underline">Registrar troca</Link>.</PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Panel title="Produto">
            <Field label="Produto" className="mb-4">
              {(p) => (
                <Select id={p.id} value={existingId} onChange={(e) => setExistingId(e.target.value)}>
                  <option value="">+ Novo produto (ainda não cadastrado)</option>
                  {products.map((c) => <option key={c.id} value={c.id}>{c.name} · {sealedLabel(c.sealed_category)} ({c.language})</option>)}
                </Select>
              )}
            </Field>
            {existing ? (
              <div className="flex items-center gap-3 rounded-2xl bg-surface-2/70 p-3">
                <CardImage path={catalogImage(existing)} alt="" fit="contain" className="size-14 rounded-md" />
                <p className="text-[14px] text-muted">As novas unidades entram em <b className="text-ink">{existing.name}</b>.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,10rem)_1fr]">
                <div className="mx-auto w-full max-w-[11rem]"><PhotoInput label="Imagem (opcional)" current={null} onFile={setPhoto} /></div>
                <div className="grid content-start gap-4">
                  <Field label="Nome do produto">{(p) => <Input id={p.id} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} placeholder="Ex.: Elite Trainer Box Fábulas Nebulosas" />}</Field>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">Categoria</legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {SEALED_CATEGORIES.map((s) => (
                        <label key={s.value} className={cx('flex h-11 cursor-pointer items-center justify-center rounded-xl border px-2 text-center text-[14px] font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring', category === s.value ? 'border-accent bg-accent-soft text-accent-text' : 'border-line-strong text-muted hover:text-ink')}>
                          <input type="radio" name="sealed-cat" className="sr-only" checked={category === s.value} onChange={() => setCategory(s.value)} />
                          {s.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <ChipGroup label="Idioma" size="sm" value={language} onChange={(v) => v && setLanguage(v)} options={LANGUAGES.filter((l) => l.value !== 'OUTRO').map((l) => ({ value: l.value, label: <><Flag lang={l.value} /> {l.name}</> }))} />
                  <Field label="Coleção" optional>{(p) => <Input id={p.id} value={collection} onChange={(e) => setCollection(e.target.value)} maxLength={160} placeholder="Ex.: Escarlate e Violeta 151" />}</Field>
                  <Field label="Observações internas" optional>{(p) => <Textarea id={p.id} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} className="min-h-16" />}</Field>
                </div>
              </div>
            )}
          </Panel>
          <Panel title="Quantidade e custo">
            <div role="radiogroup" aria-label="Forma de aquisição" className="mb-4 grid grid-cols-2 gap-2">
              {([['purchase', 'Compra', 'O valor sai do caixa'], ['manual', 'Estoque existente', 'Já estava com vocês']] as const).map(([v, l, h]) => (
                <button key={v} type="button" role="radio" aria-checked={kind === v} onClick={() => setKind(v)} className={cx('rounded-2xl border px-3 py-2.5 text-left', kind === v ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-accent/50')}>
                  <span className="block text-[14.5px] font-semibold">{l}</span>
                  <span className="block text-[12.5px] text-subtle">{h}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Quantidade">{(p) => <Input id={p.id} inputMode="numeric" pattern="[0-9]*" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 3))} className="h-11" />}</Field>
              <Field label={basis === 'unit' ? 'Custo por unidade' : 'Custo total'}>{(p) => <MoneyInput id={p.id} value={cost} onChange={setCost} />}</Field>
              <Field label="O valor informado é">
                {(p) => (
                  <Select id={p.id} value={basis} onChange={(e) => setBasis(e.target.value as 'unit' | 'total')}>
                    <option value="unit">Por unidade</option>
                    <option value="total">Total (dividido)</option>
                  </Select>
                )}
              </Field>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[12rem_1fr]">
              <DateField label="Data" value={date} onChange={setDate} />
              <Field label="Descrição" optional>{(p) => <Input id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="h-11" placeholder="Ex.: compra na distribuidora" />}</Field>
            </div>
          </Panel>
          <Panel title="Anúncio">
            <ListingOption value={listing} onChange={setListing} units={Number.isInteger(n) && n > 0 ? n : 0} cardId={existing?.id} image={existing ? (existing.front_path || existing.api_image ? 'own' : 'none') : photo ? 'own' : 'none'} />
          </Panel>
        </div>
        <Summary footer={<>{err && <p role="alert" className="mb-3 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}<Button size="lg" className="w-full" loading={busy} onClick={save}>{listing.publish ? 'Registrar e anunciar' : 'Registrar produto'}</Button></>}>
          <Row label="Produto" value={existing?.name ?? (name.trim() || '—')} sub={existing ? sealedLabel(existing.sealed_category) : sealedLabel(category)} />
          <Row label="Unidades lacradas" value={Number.isInteger(n) && n > 0 ? n : '—'} />
          <Row strong label={kind === 'purchase' ? 'Saída de caixa' : 'Custo em estoque'} value={money(total)} />
          <p className="mt-3 flex gap-2 text-[12.5px] text-subtle"><ArrowLeftRight aria-hidden className="mt-0.5 size-3.5 shrink-0" /> Produtos abertos ou fracionados ainda não entram no sistema.</p>
        </Summary>
      </div>
    </>
  )
}
