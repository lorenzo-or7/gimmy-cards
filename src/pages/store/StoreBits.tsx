import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Minus, Plus, ShoppingBag } from 'lucide-react'
import { useImageState } from '@/components/cards/CardVisuals'
import { NoImage } from '@/components/cards/NoImage'
import { Flag } from '@/components/cards/Flag'
import { cx } from '@/components/ui'
import { AVAILABILITY, conditionLabel, languageMeta, money, sealedLabel } from '@/lib/format'
import { cart } from '@/lib/store'
import type { Availability, PublicItem } from '@/lib/types'

/** Catalog image, or the universal placeholder when missing or broken. */
export function ItemArt({ item, variant = 'thumb', eager, className }: { item: Pick<PublicItem, 'image' | 'name' | 'kind'>; variant?: 'thumb' | 'full'; eager?: boolean; className?: string }) {
  return <Photo path={item.image} alt={item.name} variant={variant} eager={eager} className={cx(item.kind === 'sealed' ? 'aspect-square' : 'aspect-[5/7]', className)} />
}

/** Any image of the store (catalog image or physical photo) with the same fallback. */
export function Photo({ path, alt, variant = 'thumb', eager, className, fit = 'cover' }: { path: string | null | undefined; alt: string; variant?: 'thumb' | 'full'; eager?: boolean; className?: string; fit?: 'cover' | 'contain' }) {
  const src = useImageState(path, variant)
  const [state, setState] = useState<{ src: string; ok: boolean } | null>(null)
  const failed = !!src && state?.src === src && !state.ok
  if (!path || src === null || failed) return <NoImage alt={alt} className={className} />
  const loaded = !!src && state?.src === src && state.ok
  return (
    <div className={cx('relative overflow-hidden bg-surface-2', className)}>
      {!loaded && <div aria-hidden className="skeleton absolute inset-0" />}
      {src && (
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setState({ src, ok: true })}
          onError={() => setState({ src, ok: false })}
          className={cx('size-full transition-opacity duration-300', fit === 'cover' ? 'object-cover' : 'object-contain', loaded ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}

export function AvailabilityTag({ value, className }: { value: Availability; className?: string }) {
  const tone = value === 'available' ? 'bg-success-soft text-success' : value === 'last' ? 'bg-gold-soft text-gold-text' : 'bg-surface-2 text-subtle'
  return (
    <span className={cx('inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', tone, className)}>
      <span aria-hidden className={cx('size-1.5 rounded-full', value === 'available' ? 'bg-success' : value === 'last' ? 'bg-gold' : 'bg-subtle')} />
      {AVAILABILITY[value]}
    </span>
  )
}

export function ItemMeta({ item, className }: { item: PublicItem; className?: string }) {
  const lang = languageMeta(item.language)
  return (
    <p className={cx('flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted', className)}>
      <span className="inline-flex items-center gap-1"><Flag lang={item.language} /> {item.language === 'OUTRO' && item.language_note ? item.language_note : lang.name}</span>
      {item.kind === 'card' && item.condition && <><span aria-hidden>·</span><span title={conditionLabel(item.condition)}>{item.condition}</span></>}
      {item.kind === 'sealed' && <><span aria-hidden>·</span><span>Lacrado</span></>}
    </p>
  )
}

/** Product card used across the store. Different proportions for cards and sealed products. */
export function ItemCard({ item, priority }: { item: PublicItem; priority?: boolean }) {
  const [added, setAdded] = useState(false)
  const out = item.availability === 'unavailable'
  return (
    <article className="group relative flex h-full flex-col">
      <Link to={`/produto/${item.id}`} className="block rounded-[18px] focus-visible:outline-offset-4">
        <div className={cx('relative overflow-hidden rounded-[16px] border border-line bg-surface shadow-soft transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-translate-y-1 group-hover:border-accent/40 group-hover:shadow-pop', item.kind === 'sealed' && 'bg-[radial-gradient(circle_at_50%_35%,var(--surface-2),var(--surface))]')}>
          <ItemArt item={item} eager={priority} />
          {item.featured && <span className="absolute top-2 left-2 rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-[#0b1218]">Destaque</span>}
        </div>
        <div className="mt-3 px-0.5">
          <p className="truncate text-[12px] font-medium text-subtle">{item.kind === 'sealed' ? sealedLabel(item.category) : [item.collection, item.card_number].filter(Boolean).join(' · ') || ' '}</p>
          <h3 className="mt-0.5 line-clamp-2 text-[15px] leading-snug font-semibold text-ink">{item.name}</h3>
          <ItemMeta item={item} className="mt-1" />
        </div>
      </Link>
      <div className="mt-auto flex items-end justify-between gap-2 px-0.5 pt-3">
        <div className="min-w-0">
          <p className="tabular text-[18px] leading-none font-bold">{money(item.price)}</p>
          {item.availability === 'last' && <p className="mt-1 text-[12px] font-semibold text-gold-text">Última unidade</p>}
          {out && <p className="mt-1 text-[12px] font-semibold text-subtle">Indisponível</p>}
        </div>
        <button
          type="button"
          disabled={out}
          onClick={() => {
            cart.add(item, 1)
            setAdded(true)
            setTimeout(() => setAdded(false), 1400)
          }}
          aria-label={`Adicionar ${item.name} ao carrinho`}
          className={cx('grid size-11 shrink-0 place-items-center rounded-full border transition-[background-color,border-color,color,transform] active:scale-95 disabled:opacity-40', added ? 'border-success bg-success text-white' : 'border-line-strong text-ink hover:border-accent hover:bg-accent hover:text-accent-ink')}
        >
          {added ? <Check aria-hidden className="size-5" /> : <ShoppingBag aria-hidden className="size-[18px]" />}
        </button>
      </div>
      <span role="status" className="sr-only">{added ? `${item.name} adicionado ao carrinho` : ''}</span>
    </article>
  )
}

export function QtyStepper({ value, max, onChange, label = 'Quantidade', size = 'md' }: { value: number; max: number; onChange(v: number): void; label?: string; size?: 'sm' | 'md' }) {
  const h = size === 'sm' ? 'h-10' : 'h-12'
  const w = size === 'sm' ? 'w-10' : 'w-12'
  return (
    <div role="group" aria-label={label} className={cx('inline-flex items-stretch overflow-hidden rounded-full border border-line-strong', h)}>
      <button type="button" aria-label="Diminuir" disabled={value <= 1} onClick={() => onChange(value - 1)} className={cx('grid place-items-center text-muted hover:bg-surface-2 disabled:opacity-30', w)}><Minus className="size-4" /></button>
      <output aria-live="polite" className="tabular grid min-w-9 place-items-center px-1 text-[16px] font-semibold">{value}</output>
      <button type="button" aria-label="Aumentar" disabled={value >= max} onClick={() => onChange(value + 1)} className={cx('grid place-items-center text-muted hover:bg-surface-2 disabled:opacity-30', w)}><Plus className="size-4" /></button>
    </div>
  )
}

export function ItemGridSkeleton({ n = 8 }: { n?: number }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <li key={i}>
          <div className="skeleton aspect-[5/7] rounded-[16px]" />
          <div className="skeleton mt-3 h-3 w-2/3 rounded" />
          <div className="skeleton mt-2 h-4 w-full rounded" />
          <div className="skeleton mt-4 h-5 w-1/3 rounded" />
        </li>
      ))}
    </ul>
  )
}
