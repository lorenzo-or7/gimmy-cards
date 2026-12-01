/**
 * Product gallery: official image + the physical photos (front/back) of the
 * unit chosen by the team for this listing. Missing photos show the universal
 * placeholder; the official image is never reused as a "real" photo.
 */
import { useState } from 'react'
import { Expand } from 'lucide-react'
import { Lightbox, type Photo as LightboxPhoto } from '@/components/cards/CardVisuals'
import { cx } from '@/components/ui'
import type { PublicItem } from '@/lib/types'
import { Photo } from './StoreBits'

interface Slot {
  key: 'official' | 'front' | 'back'
  label: string
  path: string | null
  note: string
}

export function ProductGallery({ item }: { item: PublicItem }) {
  const sealed = item.kind === 'sealed'
  const slots: Slot[] = [
    {
      key: 'official',
      label: sealed ? 'Produto' : 'Imagem oficial',
      path: item.image,
      note: sealed ? 'Foto do produto.' : item.image_source === 'tcgdex' ? 'Imagem oficial do modelo da carta. A condição da unidade está ao lado.' : 'Imagem de catálogo do modelo.',
    },
    ...(sealed
      ? []
      : ([
          { key: 'front', label: 'Frente real', path: item.photos?.front ?? null, note: 'Foto da frente da unidade anunciada.' },
          { key: 'back', label: 'Verso real', path: item.photos?.back ?? null, note: 'Foto do verso da unidade anunciada.' },
        ] as Slot[])),
  ]
  const [sel, setSel] = useState(0)
  const [zoom, setZoom] = useState<number | null>(null)
  const current = slots[sel]
  const zoomable = slots.filter((s) => s.path)
  const lightbox: LightboxPhoto[] = zoomable.map((s) => ({ path: s.path, alt: `${item.name}: ${s.label.toLowerCase()}`, caption: s.label }))
  const missingNote = current.key === 'official' ? 'Este item ainda não tem imagem.' : `A equipe ainda não publicou a foto ${current.key === 'front' ? 'da frente' : 'do verso'} desta unidade.`

  return (
    <div>
      <div className={cx('relative mx-auto w-full overflow-hidden rounded-[22px] border border-line shadow-pop', sealed ? 'max-w-[520px]' : 'max-w-[420px]')}>
        {current.path ? (
          <button type="button" onClick={() => setZoom(zoomable.indexOf(current))} aria-label={`Ampliar ${current.label.toLowerCase()}`} className="group block w-full cursor-zoom-in">
            <Photo key={current.key} path={current.path} alt={`${item.name}: ${current.label.toLowerCase()}`} variant="full" eager fit={current.key === 'official' ? 'cover' : 'contain'} className={sealed ? 'aspect-square' : 'aspect-[5/7]'} />
            <span aria-hidden className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full bg-black/55 text-white opacity-90 transition-opacity group-hover:opacity-100"><Expand className="size-4" /></span>
          </button>
        ) : (
          <Photo path={null} alt={`${item.name}: ${current.label.toLowerCase()}`} className={sealed ? 'aspect-square' : 'aspect-[5/7]'} />
        )}
      </div>
      <p className="mt-3 text-center text-[12.5px] text-subtle" aria-live="polite">{current.path ? current.note : missingNote}</p>

      {slots.length > 1 && (
        <div role="tablist" aria-label="Imagens do produto" className="mx-auto mt-3 grid max-w-[420px] grid-cols-3 gap-2.5">
          {slots.map((s, i) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={sel === i}
              onClick={() => setSel(i)}
              className={cx('rounded-[14px] border-2 p-1 text-center transition-colors', sel === i ? 'border-accent' : 'border-transparent hover:border-line-strong')}
            >
              <Photo path={s.path} alt="" fit={s.key === 'official' ? 'cover' : 'contain'} className="aspect-[5/7] w-full rounded-[10px]" />
              <span className={cx('mt-1.5 block text-[12px] font-semibold', sel === i ? 'text-ink' : 'text-muted')}>{s.label}</span>
            </button>
          ))}
        </div>
      )}
      <Lightbox photos={lightbox} index={zoom} onClose={() => setZoom(null)} onIndex={setZoom} />
    </div>
  )
}
