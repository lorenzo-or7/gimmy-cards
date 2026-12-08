/** Public product page: only public fields (no cost, no unit photos, no internal notes). */
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Info, ShoppingBag } from 'lucide-react'
import { Mascot } from '@/components/brand/Mascot'
import { Flag } from '@/components/cards/Flag'
import { ButtonLink, cx, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { store } from '@/lib/api'
import { conditionLabel, CONDITIONS, languageMeta, money, sealedLabel } from '@/lib/format'
import { useContact } from '@/hooks/useContact'
import { isSupabaseConfigured } from '@/lib/backend'
import { cart, useCart, whatsappHref, whatsappMessage } from '@/lib/store'
import { ProductGallery } from './Gallery'
import { AvailabilityTag, QtyStepper } from './StoreBits'
import { WhatsAppIcon } from './StoreLayout'

export default function Product() {
  const { id = '' } = useParams()
  const q = useQuery(`store:item:${id}`, () => store.item(id), { live: { topic: 'any' } })
  const { lines } = useCart()
  const { contact, follow } = useContact()
  const [qty, setQty] = useState(1)
  const [added, setAdded] = useState(false)
  const it = q.data
  const inCart = lines.find((l) => l.id === id)?.qty ?? 0
  useEffect(() => {
    if (it) document.title = `${it.name} · Gimmy Cards`
  }, [it])
  useEffect(() => {
    if (it) setQty((v) => Math.max(1, Math.min(v, Math.max(1, it.max_qty))))
  }, [it])

  if (q.loading && !it)
    return (
      <div className="shell grid gap-8 pt-8 md:grid-cols-2">
        <Skeleton className="aspect-[5/7] w-full max-w-md rounded-[20px]" />
        <div className="space-y-3"><Skeleton className="h-6 w-1/3" /><Skeleton className="h-12 w-3/4" /><Skeleton className="h-28" /></div>
      </div>
    )
  if (q.error && !it) return <div className="shell pt-10"><ErrorState message="Não foi possível carregar o produto. Confira sua conexão." onRetry={q.reload} /></div>
  if (!it)
    return (
      <div className="shell pt-16 text-center">
        <Mascot pose="confused" width={170} className="mx-auto" />
        <h1 className="mt-4 text-[24px] font-semibold">Este anúncio não está mais no ar.</h1>
        <p className="mt-1 text-muted">Ele pode ter sido vendido ou retirado. Veja o que está disponível agora.</p>
        <ButtonLink to="/catalogo" className="mt-6">Ver o catálogo</ButtonLink>
      </div>
    )

  const out = it.availability === 'unavailable'
  const sealed = it.kind === 'sealed'
  const room = Math.max(0, it.max_qty - inCart)
  const lang = languageMeta(it.language)
  const cond = CONDITIONS.find((c) => c.value === it.condition)
  const details: [string, ReactNode][] = sealed
    ? [['Categoria', sealedLabel(it.category)], ['Idioma', <span key="l" className="inline-flex items-center gap-1.5"><Flag lang={it.language} /> {lang.name}</span>], ['Estado', 'Lacrado'], ...(it.collection ? [['Coleção', it.collection] as [string, string]] : [])]
    : [
        ['Coleção', it.collection || '—'],
        ['Número', it.card_number || '—'],
        ['Idioma', <span key="l" className="inline-flex items-center gap-1.5"><Flag lang={it.language} /> {it.language === 'OUTRO' && it.language_note ? it.language_note : lang.name}</span>],
        ['Condição', it.condition ? `${it.condition} · ${conditionLabel(it.condition)}` : '—'],
      ]

  return (
    <div className="shell pt-5 pb-6 lg:pt-8">
      <Link to={sealed ? '/selados' : '/catalogo'} className="mb-5 inline-flex h-10 items-center gap-1.5 text-[14px] font-medium text-muted hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> {sealed ? 'Produtos selados' : 'Cartas avulsas'}
      </Link>
      <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
        <div className="md:sticky md:top-28 md:self-start">
          <ProductGallery item={it} />
        </div>

        <div className="min-w-0">
          <p className="t-eyebrow">{sealed ? sealedLabel(it.category) : it.pokemon || 'Pokémon TCG'}</p>
          <h1 className="mt-2 text-[clamp(1.9rem,calc(1.3rem+2vw),3rem)] leading-[1.05]">{it.name}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="tabular text-[clamp(1.8rem,calc(1.4rem+1.2vw),2.4rem)] leading-none font-bold">{money(it.price)}</p>
            <AvailabilityTag value={it.availability} />
          </div>
          <p className="mt-2 text-[13.5px] text-subtle">Preço anunciado. O valor final e a disponibilidade são confirmados no WhatsApp.</p>

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 rounded-[20px] border border-line bg-surface/70 p-5">
            {details.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[12.5px] text-subtle">{k}</dt>
                <dd className="mt-0.5 text-[15px] font-medium break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {cond && <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted"><Info aria-hidden className="size-3.5" /> {cond.value} ({cond.label}): {cond.hint.toLowerCase()}.</p>}
          {it.description && <p className="mt-5 text-[16px] leading-relaxed whitespace-pre-line text-muted">{it.description}</p>}

          {out ? (
            <div className="mt-7 rounded-[20px] border border-line-strong p-5">
              <p className="font-semibold">Indisponível no momento.</p>
              <p className="mt-1 text-[14.5px] text-muted">Pergunte no WhatsApp se vai chegar outra unidade.</p>
            </div>
          ) : (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {it.max_qty > 1 && <QtyStepper value={qty} max={Math.max(1, room)} onChange={setQty} />}
              <button
                type="button"
                disabled={room === 0}
                onClick={() => {
                  cart.add(it, qty)
                  setAdded(true)
                  setTimeout(() => setAdded(false), 1800)
                }}
                className={cx('inline-flex h-12 min-w-[12rem] flex-1 items-center justify-center gap-2 rounded-full px-6 text-[16px] font-semibold transition-[background-color,transform] active:scale-[.98] disabled:opacity-50 sm:flex-none', added ? 'bg-success text-white' : 'bg-accent text-accent-ink')}
              >
                {added ? <><Check aria-hidden className="size-5" /> Adicionado</> : <><ShoppingBag aria-hidden className="size-5" /> Adicionar ao carrinho</>}
              </button>
              <span role="status" className="sr-only">{added ? 'Item adicionado ao carrinho' : ''}</span>
            </div>
          )}
          {inCart > 0 && (
            <p className="mt-3 text-[14px] text-muted">
              Você tem {inCart} no carrinho{room === 0 && ', o máximo disponível'}. <Link to="/carrinho" className="font-semibold text-accent-text hover:underline">Ver carrinho</Link>
            </p>
          )}
          {!out && (
            <a
              href={whatsappHref(whatsappMessage([{ qty, item: it }], { demo: !isSupabaseConfigured }), contact)}
              onClick={follow((c) => whatsappHref(whatsappMessage([{ qty, item: it }], { demo: !isSupabaseConfigured }), c))}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-[14.5px] font-semibold hover:border-[#25d366]"
            >
              <WhatsAppIcon className="size-[18px] text-[#25d366]" /> Perguntar só sobre este item <span className="sr-only">(abre o WhatsApp em nova aba)</span>
            </a>
          )}
          <p className="mt-6 text-[13px] text-subtle">Adicionar ao carrinho não reserva o item. Nada é cobrado pelo site.</p>
        </div>
      </div>
    </div>
  )
}
