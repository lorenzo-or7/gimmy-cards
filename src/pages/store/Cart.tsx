/**
 * Interest cart. Validates price and availability on load and again before
 * opening WhatsApp. Nothing is reserved, sold or charged here.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react'
import { Mascot } from '@/components/brand/Mascot'
import { ButtonLink, cx } from '@/components/ui'
import { store } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { money, sealedLabel } from '@/lib/format'
import { freshContact, openExternal } from '@/hooks/useContact'
import { isSupabaseConfigured } from '@/lib/backend'
import { cart, useCart, whatsappHref, whatsappMessage, type CartLine } from '@/lib/store'
import type { PublicItem } from '@/lib/types'
import { AvailabilityTag, ItemArt, ItemMeta, QtyStepper } from './StoreBits'
import { WhatsAppIcon } from './StoreLayout'

type Check = { status: 'idle' | 'checking' | 'ok' | 'error'; changes: string[]; error?: string }

/** Re-reads every line from the server and reports what changed. */
async function validate(lines: CartLine[]): Promise<string[]> {
  const live = await store.check(lines.map((l) => l.id))
  const byId = new Map<string, PublicItem>(live.map((i) => [i.id, i]))
  const changes: string[] = []
  for (const l of lines) {
    const now = byId.get(l.id)
    if (!now) {
      changes.push(`${l.item.name} saiu do catálogo e foi removido.`)
      cart.remove(l.id)
      continue
    }
    if (now.price !== l.item.price) changes.push(`${now.name}: o preço mudou de ${money(l.item.price)} para ${money(now.price)}.`)
    if (now.availability === 'unavailable' && l.item.availability !== 'unavailable') changes.push(`${now.name} ficou indisponível.`)
    if (now.availability !== 'unavailable' && l.qty > now.max_qty) {
      changes.push(`${now.name}: só ${now.max_qty} ${now.max_qty === 1 ? 'disponível' : 'disponíveis'}; a quantidade foi ajustada.`)
      cart.setQty(l.id, now.max_qty)
    }
  }
  cart.sync(live)
  return changes
}

export default function Cart() {
  const { lines } = useCart()
  const [check, setCheck] = useState<Check>({ status: 'idle', changes: [] })
  useEffect(() => {
    document.title = 'Carrinho · Gimmy Cards'
  }, [])
  const run = async () => {
    if (!cart.lines().length) return []
    setCheck((c) => ({ ...c, status: 'checking' }))
    try {
      const changes = await validate(cart.lines())
      setCheck({ status: 'ok', changes })
      return changes
    } catch (e) {
      setCheck({ status: 'error', changes: [], error: errorMessage(e) })
      return null
    }
  }
  useEffect(() => {
    void run()
  }, [])

  const ok = lines.filter((l) => l.item.availability !== 'unavailable')
  const unavailable = lines.filter((l) => l.item.availability === 'unavailable')
  const total = useMemo(() => ok.reduce((a, l) => a + l.qty * l.item.price, 0), [ok])
  const units = ok.reduce((a, l) => a + l.qty, 0)

  const sending = useRef(false)
  const send = async () => {
    // one send at a time: a double tap must not open two conversations
    if (sending.current) return
    sending.current = true
    try {
      // re-check stock and read the configured number right before building the message;
      // any stock change stops and is shown first
      const [changes, contact] = await Promise.all([run(), freshContact()])
      const now = cart.lines().filter((l) => l.item.availability !== 'unavailable')
      if (changes === null || changes.length > 0 || now.length === 0) return
      openExternal(whatsappHref(whatsappMessage(now, { demo: !isSupabaseConfigured }), contact))
    } finally {
      sending.current = false
    }
  }

  if (!lines.length)
    return (
      <div className="shell pt-14 pb-4 text-center">
        <Mascot pose="sleeping" width={180} className="mx-auto" />
        <h1 className="mt-5 text-[clamp(1.8rem,calc(1.3rem+1.6vw),2.6rem)]">Seu carrinho está vazio.</h1>
        <p className="mt-2 text-muted">Escolha cartas ou produtos selados e monte o pedido para enviar pelo WhatsApp.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <ButtonLink to="/catalogo">Ver cartas</ButtonLink>
          <ButtonLink to="/selados" variant="outline">Ver selados</ButtonLink>
        </div>
      </div>
    )

  return (
    <div className="shell pt-6 pb-6 lg:pt-10">
      <header className="mb-6">
        <p className="t-eyebrow">Carrinho</p>
        <h1 className="mt-1 text-[clamp(2rem,calc(1.4rem+2vw),3rem)] leading-[1.05]">Confira antes de enviar</h1>
        <p className="mt-1.5 text-[15px] text-muted">A mensagem vai com os itens e o total estimado. A compra é combinada com a equipe no WhatsApp.</p>
      </header>

      {check.status === 'checking' && <p role="status" className="mb-4 inline-flex items-center gap-2 text-[14px] text-muted"><RefreshCw aria-hidden className="size-4 animate-spin" /> Conferindo preços e disponibilidade…</p>}
      {check.status === 'error' && (
        <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4 text-[14.5px] text-danger">
          <AlertTriangle aria-hidden className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">Não conseguimos conferir o estoque agora ({check.error}). Tente de novo antes de enviar.</span>
          <button type="button" onClick={() => void run()} className="font-semibold underline">Tentar de novo</button>
        </div>
      )}
      {check.changes.length > 0 && (
        <div role="alert" className="mb-5 rounded-2xl border border-gold/40 bg-gold-soft p-4 text-[14.5px]">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle aria-hidden className="size-5 text-gold-text" /> O carrinho foi atualizado</p>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-muted">{check.changes.map((c) => <li key={c}>{c}</li>)}</ul>
          <p className="mt-2 text-muted">Confira os valores e toque em enviar de novo.</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ul className="divide-y divide-line rounded-[24px] border border-line bg-surface/70">
          {[...ok, ...unavailable].map((l) => {
            const it = l.item
            const out = it.availability === 'unavailable'
            return (
              <li key={l.id} className={cx('grid grid-cols-[5rem_minmax(0,1fr)] gap-4 p-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:p-5', out && 'opacity-60')}>
                <Link to={`/produto/${it.id}`} className="block overflow-hidden rounded-[12px] border border-line">
                  <ItemArt item={it} />
                </Link>
                <div className="min-w-0">
                  <Link to={`/produto/${it.id}`} className="line-clamp-2 text-[16px] font-semibold hover:text-accent-text">{it.name}</Link>
                  <p className="mt-0.5 truncate text-[13px] text-subtle">{it.kind === 'sealed' ? sealedLabel(it.category) : [it.collection, it.card_number].filter(Boolean).join(' · ')}</p>
                  <ItemMeta item={it} className="mt-1" />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <AvailabilityTag value={it.availability} />
                    <span className="tabular text-[13.5px] text-muted">{money(it.price)} cada</span>
                  </div>
                  <div className="mt-3 flex items-center gap-3 sm:hidden">
                    {!out && <QtyStepper size="sm" value={l.qty} max={Math.max(1, it.max_qty)} onChange={(v) => cart.setQty(l.id, v)} label={`Quantidade de ${it.name}`} />}
                    <button type="button" onClick={() => cart.remove(l.id)} aria-label={`Remover ${it.name}`} className="grid size-10 place-items-center rounded-full text-subtle hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" /></button>
                    <span className="tabular ml-auto text-[16px] font-bold">{out ? '—' : money(l.qty * it.price)}</span>
                  </div>
                </div>
                <div className="hidden flex-col items-end justify-between gap-3 sm:flex">
                  <span className="tabular text-[17px] font-bold">{out ? '—' : money(l.qty * it.price)}</span>
                  <div className="flex items-center gap-2">
                    {!out && <QtyStepper size="sm" value={l.qty} max={Math.max(1, it.max_qty)} onChange={(v) => cart.setQty(l.id, v)} label={`Quantidade de ${it.name}`} />}
                    <button type="button" onClick={() => cart.remove(l.id)} aria-label={`Remover ${it.name}`} className="grid size-10 place-items-center rounded-full text-subtle hover:bg-danger-soft hover:text-danger"><Trash2 className="size-4" /></button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-[24px] border border-line-strong bg-bg-elevated p-5 shadow-pop">
            <h2 className="text-[17px] font-semibold">Resumo</h2>
            <dl className="mt-3 space-y-2 text-[15px]">
              <div className="flex justify-between"><dt className="text-muted">Itens</dt><dd className="tabular">{units}</dd></div>
              {unavailable.length > 0 && <div className="flex justify-between text-subtle"><dt>Indisponíveis (fora da mensagem)</dt><dd className="tabular">{unavailable.length}</dd></div>}
              <div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold">Total estimado</dt><dd className="tabular text-[24px] font-bold">{money(total)}</dd></div>
            </dl>
            <button
              type="button"
              disabled={!ok.length || check.status === 'checking'}
              onClick={send}
              className="mt-5 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-[#25d366] px-5 py-3.5 text-[16px] font-semibold text-[#073b1d] transition-transform active:scale-[.98] disabled:opacity-50"
            >
              <WhatsAppIcon className="size-5" /> Solicitar pelo WhatsApp
            </button>
            <ul className="mt-4 space-y-1.5 text-[12.5px] text-subtle">
              <li>Os itens não ficam reservados e nada é cobrado pelo site.</li>
              <li>Preço e disponibilidade são confirmados pela equipe na conversa.</li>
              <li>O carrinho fica salvo só neste aparelho.</li>
              {!isSupabaseConfigured && <li className="font-semibold text-muted">Demonstração: a mensagem sai marcada como teste, com produtos fictícios.</li>}
            </ul>
            <button type="button" onClick={() => cart.clear()} className="mt-4 text-[13px] font-semibold text-muted hover:text-danger">Esvaziar carrinho</button>
          </div>
        </aside>
      </div>
    </div>
  )
}
