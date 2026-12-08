import { cx } from '@/components/ui'
import { asset } from '@/lib/paths'

/**
 * The single fallback for any missing or broken image (catalog images,
 * physical photos, sealed products, thumbnails). Official mascot + "Sem imagem".
 * It never loads the original URL again, so a broken image cannot loop.
 * Tiny thumbnails (under ~96px) show only the mascot.
 */
export function NoImage({ label = 'Sem imagem', alt, className }: { label?: string; alt?: string; className?: string }) {
  return (
    <div role="img" aria-label={alt ? `${alt} (sem imagem)` : label} className={cx('@container relative grid place-items-center overflow-hidden bg-surface-2', className)}>
      <span className="flex flex-col items-center gap-1.5 px-2 text-center">
        <img src={asset('/mascot/cartas-sm.webp')} alt="" aria-hidden width={360} height={463} loading="lazy" decoding="async" draggable={false} className="w-[44%] max-w-24 min-w-5 opacity-75 select-none" />
        <span aria-hidden className="text-[12px] font-semibold text-subtle @max-[96px]:hidden">{label}</span>
      </span>
    </div>
  )
}
