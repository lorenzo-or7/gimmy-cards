import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Crop, ImagePlus, Undo2, X } from 'lucide-react'
import { cx, Tooltip } from '@/components/ui'
import { useBackend } from '@/app/providers'
import { conditionLabel, CONDITIONS, languageMeta } from '@/lib/format'
import { assertImage, prepareCardPhoto } from '@/lib/images'
import { asset } from '@/lib/paths'
import { tcgImage } from '@/lib/tcgdex'
import type { CardCondition, CardLanguage } from '@/lib/types'
import { CropEditor } from './CropEditor'
import { NoImage } from './NoImage'
import { Flag } from './Flag'

/** Images shipped with the site (/produtos/x.webp, with a -sm.webp thumbnail). */
const staticImage = (path: string | null | undefined, variant: 'thumb' | 'full') =>
  path && /^\/produtos\/[a-z0-9-]+\.webp$/.test(path) ? asset(variant === 'thumb' ? path.replace(/\.webp$/, '-sm.webp') : path) : null

/**
 * Resolves a stored image path (TCGdex URL, site image, data URL in demo,
 * public or signed URL in production). Returns undefined while resolving and
 * null when there is no usable image (empty path or failed resolution).
 */
export function useImageState(path: string | null | undefined, variant: 'thumb' | 'full' = 'thumb') {
  const backend = useBackend()
  const direct = (p: string | null | undefined) => tcgImage(p, variant === 'thumb' ? 'low' : 'high') ?? staticImage(p, variant) ?? backend.storage.imageUrl(p, variant)
  const [src, setSrc] = useState<string | null | undefined>(() => (path ? direct(path) ?? undefined : null))
  useEffect(() => {
    if (!path) return setSrc(null)
    const now = direct(path)
    if (now) return setSrc(now)
    setSrc(undefined)
    let live = true
    void backend.storage.resolveImage(path, variant).then((u) => live && setSrc(u ?? null), () => live && setSrc(null))
    return () => {
      live = false
    }
  }, [backend, path, variant]) // eslint-disable-line react-hooks/exhaustive-deps
  return path ? src : null
}
/** Same as useImageState, with "resolving" and "missing" both as null. */
export const useImageSrc = (path: string | null | undefined, variant: 'thumb' | 'full' = 'thumb') => useImageState(path, variant) ?? null

export function CardImage({ path, alt, variant = 'thumb', className, eager, fit = 'cover' }: { path: string | null | undefined; alt: string; variant?: 'thumb' | 'full'; className?: string; eager?: boolean; fit?: 'cover' | 'contain' }) {
  const src = useImageState(path, variant)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  // empty path, failed resolution or a broken file: the universal placeholder (no retry loop)
  if (!path || src === null || (src && failed === src)) return <NoImage alt={alt} className={className} />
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
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(src)}
          className={cx('size-full transition-opacity duration-300', fit === 'cover' ? 'object-cover' : 'object-contain', loaded ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}

export function LanguageTag({ value, note, className }: { value: CardLanguage; note?: string; className?: string }) {
  const m = languageMeta(value)
  return (
    <span className={cx('inline-flex h-6 items-center gap-1 rounded-full border border-line bg-surface-2 px-2 text-[12px] font-medium whitespace-nowrap', className)} title={m.name}>
      <Flag lang={value} />
      <span>{value === 'OUTRO' && note ? note : m.label}</span>
      <span className="sr-only">({m.name})</span>
    </span>
  )
}

const condTone: Record<CardCondition, string> = {
  M: 'text-success border-success/30 bg-success-soft',
  NM: 'text-accent-text border-accent/30 bg-accent-soft',
  SP: 'text-ink border-line-strong bg-surface-2',
  MP: 'text-warning border-warning/30 bg-warning-soft',
  HP: 'text-warning border-warning/30 bg-warning-soft',
  DM: 'text-danger border-danger/30 bg-danger-soft',
}
export function ConditionTag({ value, long }: { value: CardCondition | null; long?: boolean }) {
  if (!value)
    return <span className="inline-flex h-6 items-center rounded-full border border-line-strong bg-surface-2 px-2 text-[12px] font-semibold whitespace-nowrap">Lacrado</span>
  const hint = CONDITIONS.find((c) => c.value === value)?.hint ?? ''
  return (
    <Tooltip label={`${conditionLabel(value)} · ${hint}`}>
      <span tabIndex={0} className={cx('inline-flex h-6 items-center rounded-full border px-2 text-[12px] font-semibold', condTone[value])}>
        {long ? `${conditionLabel(value)} (${value})` : value}
      </span>
    </Tooltip>
  )
}

export interface Photo {
  path: string | null
  alt: string
  caption: ReactNode
}

export function Lightbox({ photos, index, onClose, onIndex }: { photos: Photo[]; index: number | null; onClose(): void; onIndex(i: number): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const open = index !== null
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  const go = useCallback((dir: 1 | -1) => index !== null && onIndex((index + dir + photos.length) % photos.length), [index, onIndex, photos.length])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, go])
  const p = index !== null ? photos[index] : null
  return (
    <dialog ref={ref} onCancel={(e) => (e.preventDefault(), onClose())} aria-label="Foto ampliada" className="m-0 size-full max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/90">
      {p && (
        <div className="flex size-full flex-col text-white" onClick={(e) => e.target === e.currentTarget && onClose()}>
          <div className="flex items-center justify-between gap-4 p-4">
            <p className="tabular text-sm text-white/80">
              {index! + 1} / {photos.length}
            </p>
            <button type="button" onClick={onClose} aria-label="Fechar foto ampliada" className="rounded-full bg-white/10 p-2.5 hover:bg-white/20">
              <X className="size-5" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <AnimatePresence mode="wait">
              <motion.div key={index} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="aspect-[5/7] h-full max-h-[78dvh] max-w-full">
                <CardImage path={p.path} alt={p.alt} variant="full" eager fit="contain" className="size-full rounded-2xl bg-transparent" />
              </motion.div>
            </AnimatePresence>
            {photos.length > 1 && (
              <>
                <button type="button" onClick={() => go(-1)} aria-label="Foto anterior" className="absolute left-2 rounded-full bg-white/10 p-3 hover:bg-white/20 sm:left-6">
                  <ChevronLeft className="size-6" />
                </button>
                <button type="button" onClick={() => go(1)} aria-label="Próxima foto" className="absolute right-2 rounded-full bg-white/10 p-3 hover:bg-white/20 sm:right-6">
                  <ChevronRight className="size-6" />
                </button>
              </>
            )}
          </div>
          <div className="p-5 text-center text-[15px] text-white/90">{p.caption}</div>
        </div>
      )}
    </dialog>
  )
}

/**
 * Photo slot with preview, "Ajustar imagem" (crop/rotate/straighten, the V4
 * editor) and "Restaurar original". Reports the final file upward; `null`
 * means "keep the current image".
 */
export function PhotoInput({ label, current, onFile }: { label: string; current: string | null; onFile(f: File | null): void }) {
  const currentSrc = useImageSrc(current, 'full')
  const [original, setOriginal] = useState<File | null>(null)
  const [edited, setEdited] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [origUrl, setOrigUrl] = useState<string | null>(null)
  const [cropOpen, setCropOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const shown = edited ?? original
  useEffect(() => {
    if (!shown) return setPreview(null)
    const u = URL.createObjectURL(shown)
    setPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [shown])
  useEffect(() => {
    if (!original) return setOrigUrl(null)
    const u = URL.createObjectURL(original)
    setOrigUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [original])
  const pick = (f: File | null) => {
    setErr(null)
    if (!f) return
    try {
      assertImage(f)
    } catch (e) {
      return setErr((e as Error).message)
    }
    setOriginal(f)
    setEdited(null)
    onFile(f)
  }
  const id = `photo-${label}`
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{label}</p>
      <label htmlFor={id} className="group relative block aspect-[5/7] cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed border-line-strong bg-surface-2 transition-colors hover:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring">
        {preview ? (
          <img src={preview} alt={`Prévia: ${label}`} className="size-full object-contain" />
        ) : current ? (
          <CardImage path={current} alt="" variant="full" fit="contain" className="size-full" />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-center text-[13px] text-subtle">
            <span><ImagePlus aria-hidden className="mx-auto mb-2 size-6" />Escolher foto</span>
          </span>
        )}
        {edited && <span className="absolute top-2 left-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-ink">Ajustada</span>}
        {(preview || current) && <span className="absolute inset-x-2 bottom-2 rounded-lg bg-black/60 py-1 text-center text-[12px] text-white opacity-0 transition-opacity group-hover:opacity-100">Trocar foto</span>}
        <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
      </label>
      {(original || current) && (
        <div className="mt-2 grid gap-1.5">
          <button type="button" onClick={() => setCropOpen(true)} className="flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-line-strong text-[13px] font-semibold hover:border-accent hover:text-accent-text">
            <Crop aria-hidden className="size-3.5" /> Ajustar imagem
          </button>
          {edited && (
            <button
              type="button"
              onClick={() => {
                setEdited(null)
                onFile(original)
              }}
              className="flex h-8 items-center justify-center gap-1.5 rounded-[10px] text-[12px] font-semibold text-muted hover:text-ink"
            >
              <Undo2 aria-hidden className="size-3.5" /> Restaurar original
            </button>
          )}
        </div>
      )}
      {err && <p role="alert" className="mt-1.5 text-[12px] font-medium text-danger">{err}</p>}
      <CropEditor
        src={origUrl ?? currentSrc}
        title={label}
        open={cropOpen}
        onClose={() => setCropOpen(false)}
        onApply={(blob) => {
          const f = new File([blob], `${label.toLowerCase()}.webp`, { type: 'image/webp' })
          setEdited(f)
          onFile(f)
          setCropOpen(false)
        }}
      />
    </div>
  )
}

/** Optimises a photo (full 1600px + 480px thumb, WebP) and stores it. Returns the path. */
export function useUploadPhoto() {
  const backend = useBackend()
  return useCallback(
    async (file: File, side: 'front' | 'back') => {
      const { full, thumb } = await prepareCardPhoto(file)
      const folder = crypto.randomUUID()
      const path = await backend.storage.uploadCardImage(full, `${side}.webp`, folder)
      if (backend.mode === 'supabase') await backend.storage.uploadCardImage(thumb, `${side}_thumb.webp`, folder)
      return path
    },
    [backend],
  )
}
