import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Ban, Bookmark, BookmarkX, Database, Pencil, Plus, RotateCcw, ShoppingBag } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, ConditionTag, LanguageTag, Lightbox, PhotoInput } from '@/components/cards/CardVisuals'
import { CardFields, MoneyInput, moneyOf, type CardDraft } from '@/components/forms/OpForms'
import { KeyValue } from '@/components/layout/Bits'
import { Panel } from '@/components/layout/Panels'
import { Badge, Button, ButtonLink, Checkbox, ConfirmDialog, cx, EmptyState, ErrorState, Field, Modal, Select, Skeleton, Textarea } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { ACQ_LABEL, catalogImage, CONDITIONS, dateTime, day, money, refOf, SEALED_CATEGORIES, sealedLabel, UNIT_STATUS, UNIT_STATUS_TONE } from '@/lib/format'
import { tcgLangMeta } from '@/lib/tcgdex'
import { MarketPanel, UnitPhotos, UnitThumbs, useUploadCatalog } from './CardPanels'
import { ACTION_LABEL } from '@/lib/labels'
import type { CardCondition, CardDetail as Detail, HistoryEntry, SealedCategory, Unit } from '@/lib/types'

const MOVE_LABEL: Record<string, string> = {
  entry: 'Entrada no estoque', trade_in: 'Recebida em troca', trade_out: 'Entregue em troca', sale: 'Vendida', sale_cancel: 'Venda cancelada, voltou ao estoque',
  reserve: 'Reservada', release: 'Reserva liberada', write_off: 'Baixada', write_off_undo: 'Baixa desfeita', correction: 'Custo corrigido', void: 'Entrada cancelada',
}

export default function CardDetail() {
  const { id = '' } = useParams()
  const q = useQuery(`card:${id}`, () => api.card(id), { live: { topic: 'any' } })
  const [photo, setPhoto] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const c = q.data
  if (q.loading && !c) return <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_1fr]"><Skeleton className="aspect-[5/7]" /><Skeleton className="h-96" /></div>
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />
  if (!c) return <EmptyState title="Item não encontrado" mascot="confused" action={<ButtonLink to="/estoque">Voltar ao estoque</ButtonLink>} />

  const inStock = c.units.filter((u) => u.status === 'available' || u.status === 'reserved')
  const invested = inStock.reduce((a, u) => a + u.cost, 0)
  const sealed = c.kind === 'sealed'
  const cover = catalogImage(c)
  const coverSource = c.front_path ? 'Imagem enviada pela equipe' : c.api_image ? 'Imagem da TCGdex' : null
  const photos = [
    { path: cover, alt: `${c.name}, imagem de catálogo`, caption: 'Imagem de catálogo' },
    { path: c.back_path, alt: `${c.name}, verso`, caption: 'Verso' },
  ].filter((p) => p.path)

  return (
    <>
      <Link to="/estoque" className="mb-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-muted hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> Estoque
      </Link>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr]">
        <div>
          <button type="button" disabled={!cover} onClick={() => setPhoto(0)} aria-label={cover ? 'Ampliar imagem de catálogo' : undefined} className="mx-auto block w-full max-w-[260px] overflow-hidden rounded-[18px] border border-line lg:max-w-none">
            <CardImage path={cover} alt={`${c.name}, imagem de catálogo`} variant="full" eager fit={sealed ? 'contain' : 'cover'} className={cx('w-full', sealed ? 'aspect-square' : 'aspect-[5/7]')} />
          </button>
          <p className="mt-2 text-center text-[12.5px] text-subtle">{coverSource ?? 'Sem imagem de catálogo. Envie uma em Editar.'}</p>
          {c.back_path && (
            <button type="button" onClick={() => setPhoto(photos.length - 1)} className="mt-1 w-full rounded-xl py-2 text-[13.5px] font-semibold text-accent-text hover:bg-accent-soft">Ver verso</button>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="t-eyebrow">{sealed ? sealedLabel(c.sealed_category) : [c.collection, c.card_number].filter(Boolean).join(' · ') || 'Sem coleção'}</p>
              <h1 className="mt-1 text-[clamp(1.7rem,calc(1.2rem+1.4vw),2.4rem)] leading-tight font-bold">{c.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <LanguageTag value={c.language} note={c.language_note} />
                {c.pokemon && <Badge>{c.pokemon}</Badge>}
                {sealed && <Badge tone="gold">Produto selado</Badge>}
                {c.source === 'tcgdex' && c.api_id && (
                  <span title="Dados conferidos na TCGdex no cadastro" className="inline-flex h-6 items-center gap-1 rounded-full border border-line px-2 text-[12px] text-muted"><Database aria-hidden className="size-3" /> TCGdex {c.api_id}{c.api_lang ? ` · ${tcgLangMeta(c.api_lang).short}` : ''}</span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setEditing(true)}><Pencil className="size-4" /> Editar</Button>
              <ButtonLink to={`/aquisicoes/compra?carta=${c.id}`} variant="outline" icon={<Plus className="size-4" />}>Adicionar unidades</ButtonLink>
              {inStock.length > 0 && <ButtonLink to={`/vendas/nova?carta=${c.id}`} icon={<ShoppingBag className="size-4" />}>Vender</ButtonLink>}
            </div>
          </header>

          <dl className="grid grid-cols-2 gap-4 rounded-[20px] border border-line bg-surface/85 p-5 sm:grid-cols-4">
            <KeyValue label="Em estoque"><span className="tabular">{inStock.length} {inStock.length === 1 ? 'unidade' : 'unidades'}</span></KeyValue>
            <KeyValue label="Custo interno"><span className="tabular">{money(invested)}</span><span className="block text-[12px] font-normal text-subtle">só a equipe vê</span></KeyValue>
            <KeyValue label="Vendidas"><span className="tabular">{c.units.filter((u) => u.status === 'sold').length}</span></KeyValue>
            <KeyValue label="Cadastro">{c.created_by_name ?? '—'}<span className="block text-[12.5px] font-normal text-subtle">{dateTime(c.created_at)}</span></KeyValue>
          </dl>
          {(c.description || c.notes) && (
            <div className="grid gap-4 sm:grid-cols-2">
              {c.description && <div><p className="text-[12.5px] text-subtle">Descrição</p><p className="mt-1 text-[15px] whitespace-pre-line">{c.description}</p></div>}
              {c.notes && <div><p className="text-[12.5px] text-subtle">Observações internas</p><p className="mt-1 text-[15px] whitespace-pre-line">{c.notes}</p></div>}
            </div>
          )}

          <Panel title="Unidades" action={<span className="text-[12.5px] text-subtle">{sealed ? 'cada unidade com custo próprio' : 'cada unidade com custo, condição e fotos próprios'}</span>}>
            <UnitList units={c.units} title={c.name} sealed={sealed} onChanged={q.reload} />
          </Panel>

          <Panel title="Marketplace" action={<span className="text-[12.5px] text-subtle">preço público separado do custo</span>}>
            <MarketPanel card={c} />
          </Panel>

          <Panel title={sealed ? 'Histórico do produto' : 'Histórico da carta'}>
            <Timeline items={c.history} />
          </Panel>
        </div>
      </div>
      <Lightbox photos={photos} index={photo} onClose={() => setPhoto(null)} onIndex={setPhoto} />
      <EditCard card={c} open={editing} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), q.reload())} />
    </>
  )
}

function UnitList({ units, title, sealed, onChanged }: { units: Unit[]; title: string; sealed: boolean; onChanged(): void }) {
  const toast = useToast()
  const [edit, setEdit] = useState<Unit | null>(null)
  const [pics, setPics] = useState<Unit | null>(null)
  const [writeOff, setWriteOff] = useState<Unit | null>(null)
  const [undo, setUndo] = useState<Unit | null>(null)
  const [busy, setBusy] = useState(false)
  const status = async (u: Unit, s: 'available' | 'reserved' | 'written_off', note = '') => {
    setBusy(true)
    try {
      await api.setUnitStatus(u.id, s, note)
      toast({ kind: 'success', title: s === 'reserved' ? 'Unidade reservada' : s === 'written_off' ? 'Baixa registrada' : 'Unidade disponível' })
      setWriteOff(null)
      setUndo(null)
      onChanged()
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }
  if (!units.length) return <p className="text-[14px] text-muted">Nenhuma unidade.</p>
  return (
    <>
      <ul className="-mx-2 divide-y divide-line">
        {units.map((u) => {
          const live = u.status === 'available' || u.status === 'reserved'
          return (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3">
              <span className="tabular w-14 text-[13px] font-semibold text-subtle">{refOf('unit', u.ref)}</span>
              {!sealed && <UnitThumbs unit={u} onOpen={() => setPics(u)} />}
              <ConditionTag value={u.condition} />
              <span className="min-w-0 flex-1 basis-40">
                <span className="tabular block text-[15px] font-semibold">{money(u.cost)}</span>
                <span className="block text-[12.5px] text-subtle">
                  {ACQ_LABEL[u.source]} {u.source === 'trade' ? refOf('trade', u.source_ref) : refOf(u.source === 'purchase' ? 'purchase' : 'manual', u.source_ref)} · {day(u.acquired_on)}
                  {u.sale && <> · vendida por {money(u.sale.price)} em {day(u.sale.occurred_on)}</>}
                </span>
              </span>
              <Badge tone={UNIT_STATUS_TONE[u.status]}>{UNIT_STATUS[u.status]}</Badge>
              <span className="flex gap-1">
                {live && (
                  <>
                    <IconBtn label={`Vender ${refOf('unit', u.ref)}`} to={`/vendas/nova?unidade=${u.id}`}><ShoppingBag className="size-4" /></IconBtn>
                    <IconBtn label={u.status === 'reserved' ? 'Liberar reserva' : 'Reservar'} onClick={() => status(u, u.status === 'reserved' ? 'available' : 'reserved')} disabled={busy}>
                      {u.status === 'reserved' ? <BookmarkX className="size-4" /> : <Bookmark className="size-4" />}
                    </IconBtn>
                    <IconBtn label="Corrigir unidade" onClick={() => setEdit(u)}><Pencil className="size-4" /></IconBtn>
                    <IconBtn label="Dar baixa (perda ou dano)" onClick={() => setWriteOff(u)} danger><Ban className="size-4" /></IconBtn>
                  </>
                )}
                {u.status === 'written_off' && <IconBtn label="Desfazer baixa" onClick={() => setUndo(u)}><RotateCcw className="size-4" /></IconBtn>}
                {u.sale && <IconBtn label={`Abrir venda ${refOf('sale', u.sale.ref)}`} to={`/vendas/${u.sale.id}`}><ShoppingBag className="size-4" /></IconBtn>}
              </span>
            </li>
          )
        })}
      </ul>
      <ConfirmDialog
        open={!!writeOff}
        onClose={() => setWriteOff(null)}
        onConfirm={(r) => writeOff && status(writeOff, 'written_off', r)}
        title={`Dar baixa em ${writeOff ? refOf('unit', writeOff.ref) : ''}?`}
        description={`A unidade sai do estoque e o custo (${money(writeOff?.cost)}) entra no resultado como perda. Fica registrado no histórico e pode ser desfeito.`}
        confirmLabel="Dar baixa"
        tone="danger"
        loading={busy}
        requireReason
        reasonLabel="Motivo (ex.: carta danificada, extraviada)"
      />
      <ConfirmDialog
        open={!!undo}
        onClose={() => setUndo(null)}
        onConfirm={(r) => undo && status(undo, 'available', r)}
        title="Desfazer a baixa?"
        description="A unidade volta ao estoque e a perda sai do resultado."
        confirmLabel="Desfazer baixa"
        loading={busy}
        requireReason
      />
      <EditUnit unit={edit} sealed={sealed} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), onChanged())} />
      <UnitPhotos unit={pics} title={title} onClose={() => setPics(null)} onSaved={() => (setPics(null), onChanged())} />
    </>
  )
}

function IconBtn({ label, children, onClick, to, disabled, danger }: { label: string; children: ReactNode; onClick?(): void; to?: string; disabled?: boolean; danger?: boolean }) {
  const cls = cx('grid size-9 place-items-center rounded-[10px] border border-line-strong text-muted transition-colors disabled:opacity-40', danger ? 'hover:border-danger/40 hover:bg-danger-soft hover:text-danger' : 'hover:border-accent hover:text-accent-text')
  return to ? (
    <Link to={to} aria-label={label} title={label} className={cls}>{children}</Link>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={cls}>{children}</button>
  )
}

function EditUnit({ unit, sealed, onClose, onSaved }: { unit: Unit | null; sealed: boolean; onClose(): void; onSaved(): void }) {
  const toast = useToast()
  const [cond, setCond] = useState<CardCondition>('NM')
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (unit) {
      setCond(unit.condition ?? 'NM')
      setCost(String(unit.cost).replace('.', ','))
      setNotes(unit.notes)
      setErr(null)
    }
  }, [unit])
  const save = async () => {
    const c = moneyOf(cost)
    if (!Number.isFinite(c) || c < 0) return setErr('Informe um custo válido.')
    setBusy(true)
    try {
      await api.updateUnit(unit!.id, { ...(sealed ? {} : { condition: cond }), cost: c, notes })
      toast({ kind: 'success', title: 'Unidade corrigida', body: 'A alteração ficou registrada no histórico.' })
      onSaved()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={!!unit} onClose={() => !busy && onClose()} title={`Corrigir ${unit ? refOf('unit', unit.ref) : ''}`} description="Use para corrigir um lançamento. O valor anterior fica guardado no histórico." footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar correção</Button></>}>
      <div className="grid gap-4 pb-2">
        {!sealed && <Field label="Condição">
          {(p) => (
            <select id={p.id} value={cond} onChange={(e) => setCond(e.target.value as CardCondition)} className="h-11 rounded-2xl border border-line-strong bg-surface px-3 text-[15px]">
              {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.value} · {c.label}</option>)}
            </select>
          )}
        </Field>}
        <Field label="Custo da unidade">{(p) => <MoneyInput id={p.id} value={cost} onChange={setCost} />}</Field>
        <Field label="Observações" optional>{(p) => <Textarea id={p.id} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} className="min-h-16" />}</Field>
        {err && <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
      </div>
    </Modal>
  )
}

function EditCard({ card, open, onClose, onSaved }: { card: Detail; open: boolean; onClose(): void; onSaved(): void }) {
  const toast = useToast()
  const upload = useUploadCatalog()
  const facets = useQuery('facets', api.facets)
  const [v, setV] = useState<CardDraft>(card)
  const [front, setFront] = useState<File | null>(null)
  const [category, setCategory] = useState<SealedCategory>(card.sealed_category ?? 'etb')
  const [hideApi, setHideApi] = useState(false)
  const sealed = card.kind === 'sealed'
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setV({ name: card.name, pokemon: card.pokemon, collection: card.collection, card_number: card.card_number, language: card.language, language_note: card.language_note, description: card.description, notes: card.notes })
      setFront(null)
      setHideApi(false)
      setCategory(card.sealed_category ?? 'etb')
      setErr(null)
    }
  }, [open, card])
  const save = async () => {
    if (!v.name.trim()) return setErr(sealed ? 'Informe o nome do produto.' : 'Informe o nome da carta.')
    setBusy(true)
    try {
      const fp = front ? await upload(front) : undefined
      await api.updateCard(card.id, { ...v, ...(fp ? { front_path: fp } : {}), ...(hideApi ? { api_image: null } : {}), ...(sealed ? { sealed_category: category } : {}) })
      toast({ kind: 'success', title: sealed ? 'Produto atualizado' : 'Carta atualizada' })
      onSaved()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={sealed ? 'Editar produto selado' : 'Editar carta'} size="lg" footer={<><Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={save}>Salvar alterações</Button></>}>
      <div className="grid gap-6 pb-3 md:grid-cols-[minmax(0,11rem)_1fr]">
        <div className="self-start">
          <PhotoInput key={'f' + String(open)} label="Imagem de catálogo" current={card.front_path ?? (hideApi ? null : card.api_image)} onFile={setFront} />
          <p className="mt-2 text-[12px] text-subtle">Imagem do modelo, usada no estoque e no marketplace. As fotos das unidades ficam em cada unidade.</p>
          {card.api_image && !card.front_path && (
            <div className="mt-3"><Checkbox label="Não usar a imagem da TCGdex" checked={hideApi} onChange={setHideApi} /></div>
          )}
        </div>
        <div className="grid content-start gap-4">
          {sealed && (
            <Field label="Categoria">
              {(p) => <Select id={p.id} value={category} onChange={(e) => setCategory(e.target.value as SealedCategory)}>{SEALED_CATEGORIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>}
            </Field>
          )}
          <CardFields value={v} onChange={setV} facets={facets.data} sealed={sealed} />
        </div>
      </div>
      {err && <p role="alert" className="mb-3 rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
    </Modal>
  )
}

function Timeline({ items }: { items: HistoryEntry[] }) {
  if (!items.length) return <p className="text-[14px] text-muted">Sem movimentações.</p>
  return (
    <ol className="relative space-y-3 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-line-strong">
      {items.map((h, i) => {
        const isMove = h.unit_ref !== undefined
        const title = isMove ? `${MOVE_LABEL[h.kind] ?? h.kind} · ${refOf('unit', h.unit_ref)}` : ACTION_LABEL[h.kind] ?? h.kind
        const link = h.sale_id ? `/vendas/${h.sale_id}` : h.trade_id ? `/aquisicoes/${h.trade_id}` : null
        return (
          <li key={i} className="relative pl-6">
            <span aria-hidden className={cx('absolute top-1.5 left-0 size-[11px] rounded-full border-2 border-bg', h.kind === 'sale' ? 'bg-accent' : h.kind === 'write_off' ? 'bg-danger' : 'bg-line-strong')} />
            <p className="text-[14px] font-medium">
              {title}
              {h.amount !== undefined && h.amount !== null && <span className="tabular font-normal text-muted"> · {money(h.amount)}</span>}
              {link && <Link to={link} className="ml-1.5 text-[13px] font-semibold text-accent-text hover:underline">{h.sale_ref ? refOf('sale', h.sale_ref) : refOf('trade', h.trade_ref)}</Link>}
            </p>
            <p className="text-[12.5px] text-subtle">
              {h.actor ?? 'sistema'} · {dateTime(h.at)}
              {h.note && <> · {h.note}</>}
              {!isMove && h.kind === 'card.updated' && <> · dados anteriores guardados</>}
            </p>
          </li>
        )
      })}
    </ol>
  )
}

