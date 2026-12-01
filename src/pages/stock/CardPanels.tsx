/**
 * V8 pieces of the item detail: physical photos of each unit, and the
 * marketplace listing (public price kept apart from the acquisition cost).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Eye, EyeOff, Star, Store, Trash2 } from 'lucide-react'
import { useBackend, useToast } from '@/app/providers'
import { CardImage, ConditionTag, PhotoInput, useUploadPhoto } from '@/components/cards/CardVisuals'
import { MoneyInput, moneyOf } from '@/components/forms/OpForms'
import { Badge, Button, Checkbox, cx, Field, Modal, Skeleton, Textarea } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { conditionLabel, CONDITIONS, dateTime, money, refOf } from '@/lib/format'
import { resizeToWebp, assertImage } from '@/lib/images'
import type { CardCondition, CardDetail, Listing, Unit } from '@/lib/types'

/** Optimises and stores a CATALOG image (public bucket in production). */
export function useUploadCatalog() {
  const backend = useBackend()
  return useCallback(
    async (file: File) => {
      assertImage(file)
      const [full, thumb] = await Promise.all([resizeToWebp(file, 1200, 0.84), resizeToWebp(file, 480, 0.78)])
      const folder = crypto.randomUUID()
      const path = await backend.storage.uploadCatalogImage(full, 'catalog.webp', folder)
      if (backend.mode === 'supabase') await backend.storage.uploadCatalogImage(thumb, 'catalog_thumb.webp', folder)
      return path
    },
    [backend],
  )
}

// ---------------------------------------------------------------------
// Physical photos of one unit (front / back). Never published automatically.
// ---------------------------------------------------------------------
export function UnitPhotos({ unit, title, onClose, onSaved }: { unit: Unit | null; title: string; onClose(): void; onSaved(): void }) {
  const toast = useToast()
  const upload = useUploadPhoto()
  const [front, setFront] = useState<File | null>(null)
  const [back, setBack] = useState<File | null>(null)
  const [remove, setRemove] = useState<{ front: boolean; back: boolean }>({ front: false, back: false })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setFront(null)
    setBack(null)
    setRemove({ front: false, back: false })
    setErr(null)
  }, [unit])
  const dirty = !!front || !!back || remove.front || remove.back
  const save = async () => {
    if (!unit || !dirty) return onClose()
    setBusy(true)
    setErr(null)
    try {
      const [fp, bp] = await Promise.all([front ? upload(front, 'front') : undefined, back ? upload(back, 'back') : undefined])
      await api.updateUnit(unit.id, {
        ...(fp ? { front_path: fp } : remove.front ? { front_path: null } : {}),
        ...(bp ? { back_path: bp } : remove.back ? { back_path: null } : {}),
      })
      toast({ kind: 'success', title: 'Fotos salvas', body: 'Ficam no painel. Só aparecem no marketplace se forem escolhidas no anúncio.' })
      onSaved()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!unit}
      onClose={() => !busy && onClose()}
      title={`Fotos de ${unit ? refOf('unit', unit.ref) : ''}`}
      description={<>Fotos da unidade real de <b>{title}</b>, para conferir a condição. Opcionais; só vão para o marketplace se você escolher esta unidade no anúncio.</>}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={save} disabled={!dirty}>Salvar fotos</Button></>}
    >
      <div className="grid grid-cols-2 gap-3 pb-2">
        {(['front', 'back'] as const).map((side) => {
          const current = side === 'front' ? unit?.front_path : unit?.back_path
          const label = side === 'front' ? 'Frente' : 'Verso'
          return (
            <div key={side + (unit?.id ?? '')}>
              <PhotoInput label={label} current={remove[side] ? null : current ?? null} onFile={(f) => (side === 'front' ? setFront(f) : setBack(f), f && setRemove((r) => ({ ...r, [side]: false })))} />
              {current && !remove[side] && !(side === 'front' ? front : back) && (
                <button type="button" onClick={() => setRemove((r) => ({ ...r, [side]: true }))} className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] text-[12.5px] font-semibold text-muted hover:bg-danger-soft hover:text-danger">
                  <Trash2 aria-hidden className="size-3.5" /> Remover foto
                </button>
              )}
              {remove[side] && (
                <button type="button" onClick={() => setRemove((r) => ({ ...r, [side]: false }))} className="mt-1.5 w-full text-center text-[12.5px] font-semibold text-accent-text hover:underline">
                  Manter a foto atual
                </button>
              )}
            </div>
          )
        })}
      </div>
      {err && <p role="alert" className="mb-2 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
    </Modal>
  )
}

export function UnitThumbs({ unit, onOpen }: { unit: Unit; onOpen(): void }) {
  const has = unit.front_path || unit.back_path
  return (
    <button type="button" onClick={onOpen} aria-label={has ? `Ver ou trocar fotos de ${refOf('unit', unit.ref)}` : `Adicionar fotos de ${refOf('unit', unit.ref)}`} title={has ? 'Fotos da unidade' : 'Adicionar fotos'} className="flex shrink-0 items-center gap-1 rounded-[10px] border border-line-strong p-1 transition-colors hover:border-accent">
      {has ? (
        <>
          <CardImage path={unit.front_path} alt="" className="h-9 w-[26px] rounded-[5px]" />
          <CardImage path={unit.back_path} alt="" className="h-9 w-[26px] rounded-[5px]" />
        </>
      ) : (
        <span className="grid h-9 w-[54px] place-items-center text-subtle"><Camera aria-hidden className="size-4" /></span>
      )}
    </button>
  )
}

// ---------------------------------------------------------------------
// Marketplace listing for this item
// ---------------------------------------------------------------------
export function MarketPanel({ card }: { card: CardDetail }) {
  const toast = useToast()
  const q = useQuery(`listings:${card.id}`, () => api.listings({ card_id: card.id }), { live: { topic: 'any' } })
  const [edit, setEdit] = useState<{ listing: Listing | null; condition: CardCondition | null } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const sealed = card.kind === 'sealed'
  const availableBy = useMemo(() => {
    const m = new Map<string, number>()
    for (const u of card.units) if (u.status === 'available') m.set(u.condition ?? '*', (m.get(u.condition ?? '*') ?? 0) + 1)
    return m
  }, [card.units])
  const listings = q.data ?? []
  const listedConds = new Set(listings.map((l) => l.condition ?? '*'))
  const missing = sealed ? (listedConds.has('*') || !availableBy.get('*') ? [] : [null]) : CONDITIONS.map((c) => c.value).filter((c) => !listedConds.has(c) && availableBy.get(c))

  const toggle = async (l: Listing) => {
    setBusy(l.id)
    try {
      await api.setPublished(l.id, !l.published)
      toast({ kind: 'success', title: l.published ? 'Anúncio retirado do marketplace' : 'Anúncio publicado', body: l.published ? 'O item continua no estoque.' : undefined })
      void q.reload()
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {q.loading && !q.data ? (
        <Skeleton className="h-20" />
      ) : (
        <div className="space-y-3">
          {listings.length === 0 && missing.length === 0 && (
            <p className="text-[14px] text-muted">Sem unidade disponível para anunciar. Reservadas e vendidas nunca aparecem no marketplace.</p>
          )}
          {listings.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
              {!sealed && <ConditionTag value={l.condition} />}
              <div className="min-w-0 flex-1 basis-40">
                <p className="tabular text-[17px] font-bold">{money(l.price)}</p>
                <p className="text-[12.5px] text-subtle">
                  {l.available} {l.available === 1 ? 'disponível' : 'disponíveis'} · atualizado por {l.updated_by_name ?? '—'} em {dateTime(l.updated_at)}
                </p>
              </div>
              {l.featured && <Badge tone="accent"><Star aria-hidden className="size-3" /> Destaque</Badge>}
              <Badge tone={l.published ? (l.available ? 'success' : 'warning') : 'neutral'} dot>
                {l.published ? (l.available ? 'No marketplace' : 'Publicado, sem estoque') : 'Oculto'}
              </Badge>
              <span className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setEdit({ listing: l, condition: l.condition })}>Editar</Button>
                <Button size="sm" variant="ghost" loading={busy === l.id} onClick={() => toggle(l)} aria-label={l.published ? 'Retirar anúncio' : 'Publicar anúncio'}>
                  {l.published ? <EyeOff className="size-4" /> : <Eye className="size-4" />} {l.published ? 'Retirar' : 'Publicar'}
                </Button>
              </span>
            </div>
          ))}
          {missing.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {missing.map((c) => (
                <Button key={c ?? '*'} variant={listings.length ? 'outline' : 'primary'} size="sm" onClick={() => setEdit({ listing: null, condition: c })}>
                  <Store className="size-4" /> Anunciar{c ? ` ${c}` : ''} · {availableBy.get(c ?? '*')} {availableBy.get(c ?? '*') === 1 ? 'disponível' : 'disponíveis'}
                </Button>
              ))}
            </div>
          )}
          {listings.some((l) => l.published) && (
            <p className="text-[12.5px] text-subtle">O preço anunciado é só uma referência pública. A venda registra o valor negociado e o lucro usa o custo de cada unidade. <Link to={`/produto/${listings.find((l) => l.published)!.id}`} target="_blank" className="font-semibold text-accent-text hover:underline">Ver no marketplace</Link></p>
          )}
        </div>
      )}
      <ListingModal card={card} state={edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), void q.reload())} />
    </>
  )
}

function ListingModal({ card, state, onClose, onSaved }: { card: CardDetail; state: { listing: Listing | null; condition: CardCondition | null } | null; onClose(): void; onSaved(): void }) {
  const toast = useToast()
  const [price, setPrice] = useState('')
  const [description, setDescription] = useState('')
  const [featured, setFeatured] = useState(false)
  const [published, setPublished] = useState(true)
  const [photoUnit, setPhotoUnit] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const backend = useBackend()
  const uploadCatalog = useUploadCatalog()
  useEffect(() => {
    if (!state) return
    setPhotoUnit(state.listing?.photo_unit_live ? state.listing.photo_unit_id ?? '' : '')
    setPrice(state.listing ? String(state.listing.price).replace('.', ',') : '')
    setDescription(state.listing?.description ?? '')
    setFeatured(state.listing?.featured ?? false)
    setPublished(state.listing?.published ?? true)
    setErr(null)
  }, [state])
  const sameUnits = card.units.filter((u) => u.status === 'available' && (u.condition ?? null) === (state?.condition ?? null))
  const costs = sameUnits.map((u) => u.cost)
  const withPhotos = card.kind === 'card' ? sameUnits.filter((u) => u.front_path || u.back_path) : []
  /** Public copy of a private photo (catalog bucket in production; data URL in the demo). */
  const publish = async (path: string | null) => {
    if (!path) return null
    const url = await backend.storage.resolveImage(path, 'full')
    if (!url) throw new Error('Não foi possível ler a foto da unidade.')
    const blob = await (await fetch(url)).blob()
    return uploadCatalog(new File([blob], 'unit.webp', { type: blob.type || 'image/webp' }))
  }
  const save = async () => {
    const p = moneyOf(price)
    if (!Number.isFinite(p) || p <= 0) return setErr('Informe um preço de anúncio maior que zero.')
    setBusy(true)
    setErr(null)
    try {
      const before = state?.listing?.photo_unit_live ? state.listing.photo_unit_id ?? '' : ''
      let photos = {}
      if (photoUnit !== before || (photoUnit && !state?.listing?.photo_front && !state?.listing?.photo_back)) {
        const u = withPhotos.find((x) => x.id === photoUnit)
        photos = u ? { photo_unit_id: u.id, photo_front: await publish(u.front_path), photo_back: await publish(u.back_path) } : { photo_unit_id: '' }
      }
      await api.saveListing({ id: state?.listing?.id, card_id: card.id, condition: state?.condition ?? null, price: p, description: description.trim(), featured, published, ...photos })
      toast({ kind: 'success', title: published ? 'Anúncio salvo e publicado' : 'Anúncio salvo (oculto)' })
      onSaved()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const cond = state?.condition
  return (
    <Modal
      open={!!state}
      onClose={() => !busy && onClose()}
      title={state?.listing ? 'Editar anúncio' : 'Anunciar no marketplace'}
      description={<>{card.name}{cond ? <> · {cond} ({conditionLabel(cond)})</> : card.kind === 'sealed' ? ' · lacrado' : ''}</>}
      footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar anúncio</Button></>}
    >
      <div className="grid gap-4 pb-2">
        <Field label="Preço anunciado" hint="O que o cliente vê. Não altera o custo de aquisição e pode ser negociado na venda.">
          {(p) => <MoneyInput id={p.id} value={price} onChange={setPrice} aria-describedby={p.describedBy} />}
        </Field>
        {costs.length > 0 && (
          <p className="-mt-2 text-[12.5px] text-subtle">Custo interno das unidades disponíveis: {[...new Set(costs)].map(money).join(', ')} (não aparece para o público)</p>
        )}
        <Field label="Descrição pública" optional>
          {(p) => <Textarea id={p.id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} className="min-h-16" placeholder="Ex.: carta conferida, centralização boa" />}
        </Field>
        {card.kind === 'card' && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Fotos reais no marketplace</legend>
            {withPhotos.length === 0 ? (
              <p className="text-[13px] text-subtle">Nenhuma unidade disponível {state?.condition ? `em ${state.condition} ` : ''}tem fotos. Adicione as fotos pela câmera ao lado da unidade; o anúncio mostra “Sem imagem” para frente e verso.</p>
            ) : (
              <div className="grid gap-2">
                {[{ id: '', label: 'Não mostrar fotos da unidade' }, ...withPhotos.map((u) => ({ id: u.id, label: `${refOf('unit', u.ref)}: ${[u.front_path && 'frente', u.back_path && 'verso'].filter(Boolean).join(' e ')}`, unit: u }))].map((o) => (
                  <label key={o.id || 'none'} className={cx('flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 text-[14px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring', photoUnit === o.id ? 'border-accent bg-accent-soft' : 'border-line-strong')}>
                    <input type="radio" name="photo-unit" className="size-4 accent-[var(--accent)]" checked={photoUnit === o.id} onChange={() => setPhotoUnit(o.id)} />
                    {'unit' in o && o.unit && <span className="flex gap-1"><CardImage path={o.unit.front_path} alt="" className="h-10 w-7 rounded" /><CardImage path={o.unit.back_path} alt="" className="h-10 w-7 rounded" /></span>}
                    <span>{o.label}</span>
                  </label>
                ))}
                <p className="text-[12.5px] text-subtle">Mostre as fotos da unidade que será entregue. Se ela for vendida, as fotos saem do anúncio automaticamente.</p>
              </div>
            )}
          </fieldset>
        )}
        <Checkbox label="Mostrar em destaque" description="Aparece primeiro na página inicial do marketplace." checked={featured} onChange={setFeatured} />
        <Checkbox label="Publicar agora" description="Desmarque para salvar o preço sem mostrar o item." checked={published} onChange={setPublished} />
        <p className={cx('rounded-2xl bg-surface-2/70 p-3 text-[13px] text-muted')}>O marketplace mostra a imagem de catálogo, nome, coleção, idioma{card.kind === 'card' ? ', condição, as fotos da unidade escolhida acima' : ''}, preço e se há disponibilidade. Custos e observações internas nunca são publicados.</p>
        {err && <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
      </div>
    </Modal>
  )
}
