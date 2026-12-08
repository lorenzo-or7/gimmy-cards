/**
 * Marketplace hero (V9). Editorial headline on the left; on the right a lit
 * "display case" with the three featured cards as one composition: shared
 * perspective, layered depth (rings, floor light, reflections), a slow
 * holographic sheen and a light pointer tilt. Phones get their own layout:
 * headline, then the case, with the search overlapping its base.
 * All motion is transform/opacity only and stops under prefers-reduced-motion.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react'
import { ArrowRight, Search } from 'lucide-react'
import { mascotSrc } from '@/components/brand/Mascot'
import { cx } from '@/components/ui'
import { money } from '@/lib/format'
import type { PublicItem } from '@/lib/types'
import { Photo } from './StoreBits'

const EASE = [0.2, 0.8, 0.2, 1] as const

/** Only one case is rendered (no hidden duplicate images): wide screens put it on the right. */
const WIDE = '(min-width: 1024px)'
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  )
}

/** Position of each card in the case (left, centre, right). */
const SLOTS = [
  { x: '-62%', z: -90, ry: 24, rz: -7, y: 22, delay: 0.18 },
  { x: '0%', z: 40, ry: 0, rz: 0, y: 0, delay: 0.06 },
  { x: '62%', z: -90, ry: -24, rz: 7, y: 22, delay: 0.3 },
]

function Showcase({ items, loading, compact }: { items: PublicItem[]; loading?: boolean; compact?: boolean }) {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const px = useMotionValue(0)
  const py = useMotionValue(0)
  const rx = useSpring(useTransform(py, [-0.5, 0.5], [5, -5]), { stiffness: 120, damping: 18 })
  const ry = useSpring(useTransform(px, [-0.5, 0.5], [-7, 7]), { stiffness: 120, damping: 18 })
  const cards = items.filter((i) => i.kind === 'card' && i.image).slice(0, 3)
  // order: second-best on the left, best in the centre, third on the right
  const placed = cards.length === 3 ? [cards[1], cards[0], cards[2]] : cards.length === 2 ? [cards[1], cards[0]] : cards
  const slots = placed.length === 2 ? [SLOTS[0], SLOTS[1]] : placed.length === 1 ? [SLOTS[1]] : SLOTS
  const hero = cards[0]

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse' || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    px.set((e.clientX - r.left) / r.width - 0.5)
    py.set((e.clientY - r.top) / r.height - 0.5)
  }
  const leave = () => (px.set(0), py.set(0))

  return (
    <div ref={ref} onPointerMove={move} onPointerLeave={leave} className={cx('hero-case relative isolate mx-auto w-full', compact ? 'aspect-[1/0.7] max-w-[440px] sm:aspect-[1/0.78]' : 'aspect-[1/0.94] max-w-[600px]')}>
      {/* light and geometry behind the cards */}
      <div aria-hidden className="hero-ambient absolute inset-[-8%] -z-10" />
      <svg aria-hidden viewBox="0 0 600 600" className="absolute inset-0 -z-10 size-full text-accent opacity-[.55]" fill="none">
        <circle cx="300" cy="300" r="148" stroke="currentColor" strokeOpacity=".22" />
        <circle cx="300" cy="300" r="214" stroke="currentColor" strokeOpacity=".14" strokeDasharray="2 7" />
        <circle cx="300" cy="300" r="282" stroke="currentColor" strokeOpacity=".08" />
        <path d="M300 34v38M34 300h38M528 300h38" stroke="currentColor" strokeOpacity=".3" strokeLinecap="round" />
        <path d="M300 84 L318 102 L300 120 L282 102Z" fill="currentColor" fillOpacity=".25" />
      </svg>
      <div aria-hidden className="hero-floor absolute inset-x-[8%] bottom-[2%] -z-10 h-[22%]" />

      {placed.length === 0 && loading ? (
        <div aria-hidden className={cx('absolute inset-x-0 mx-auto', compact ? 'top-[5%] w-[34%]' : 'top-[7%] w-[39%]')}>
          {SLOTS.map((s, i) => (
            <div key={i} style={{ transform: `translateX(${s.x}) translateY(${s.y}px) rotate(${s.rz}deg)` }} className={cx('skeleton aspect-[5/7] w-full rounded-[14px]', i !== 1 && 'absolute inset-x-0 top-0 opacity-60')} />
          ))}
        </div>
      ) : placed.length === 0 ? (
        <img src={mascotSrc('collector', true)} alt="" aria-hidden width={360} height={463} className="absolute inset-x-0 bottom-[8%] mx-auto h-auto w-[46%] max-w-[240px]" />
      ) : (
        <motion.div style={reduce ? undefined : { rotateX: rx, rotateY: ry }} className="hero-stage absolute inset-0 [transform-style:preserve-3d]">
          <div className={cx('absolute inset-x-0 mx-auto [transform-style:preserve-3d]', compact ? 'top-[5%] w-[34%]' : 'top-[7%] w-[39%]', !reduce && 'hero-float')}>
            {placed.map((it, i) => {
              const s = slots[i]
              return (
                <motion.div
                  key={it.id}
                  initial={reduce ? false : { opacity: 0, y: 60, rotateY: 0, rotateZ: 0 }}
                  animate={{ opacity: 1, y: s.y, rotateY: s.ry, rotateZ: s.rz }}
                  transition={{ duration: 0.9, delay: s.delay, ease: EASE }}
                  style={{ x: s.x, z: s.z, zIndex: s.z > 0 ? 3 : 1 }}
                  className={cx('hero-card', i === 0 ? 'relative' : 'absolute inset-x-0 top-0', s.z > 0 && 'hero-card-front')}
                >
                  <Link to={`/produto/${it.id}`} aria-label={`${it.name}, ${money(it.price)}`} className="block overflow-hidden rounded-[4.8%/3.4%] focus-visible:outline-offset-4">
                    <Photo path={it.image} alt="" variant="full" eager className="aspect-[5/7] w-full" />
                    <span aria-hidden className="hero-sheen" />
                  </Link>
                </motion.div>
              )
            })}
          </div>
        </motion.div>
      )}

      {hero && !compact && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.75, ease: EASE }}
          className="absolute right-[4%] bottom-[13%] z-10"
        >
          <Link to={`/produto/${hero.id}`} className="hero-tag flex items-center gap-3 rounded-2xl py-2 pr-3 pl-3.5 shadow-pop">
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold tracking-[0.12em] text-accent-text uppercase">Em destaque</span>
              <span className="block max-w-[13rem] truncate text-[14.5px] font-semibold">{hero.name}</span>
            </span>
            <span className="tabular text-[15px] font-bold whitespace-nowrap">{money(hero.price)}</span>
          </Link>
        </motion.div>
      )}
    </div>
  )
}

function HeroSearch({ className }: { className?: string }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    nav(q.trim() ? `/catalogo?q=${encodeURIComponent(q.trim())}` : '/catalogo')
  }
  return (
    <form role="search" data-fab-avoid onSubmit={submit} className={cx('hero-search flex items-center gap-2 rounded-[22px] p-2 focus-within:ring-2 focus-within:ring-accent/60', className)}>
      <label htmlFor="hero-search" className="sr-only">Buscar por Pokémon, carta ou coleção</label>
      <Search aria-hidden className="ml-2.5 size-5 shrink-0 text-subtle" />
      <input id="hero-search" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar Pokémon, carta ou coleção" className="h-12 min-w-0 flex-1 bg-transparent text-[16px] placeholder:text-subtle focus:outline-none sm:text-[17px]" />
      <button type="submit" className="h-12 shrink-0 rounded-[16px] bg-accent px-5 text-[15px] font-semibold text-accent-ink transition-transform active:scale-[.97]">Buscar</button>
    </form>
  )
}

export function Hero({ featured, loading, counts }: { featured: PublicItem[]; loading?: boolean; counts?: { card: number; sealed: number } }) {
  const reduce = useReducedMotion()
  const wide = useWide()
  // the floating loop pauses while the hero is off screen
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = section.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => el.classList.toggle('is-offscreen', !e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const links = [
    { to: '/catalogo', label: 'Cartas avulsas', n: counts?.card },
    { to: '/selados', label: 'Produtos selados', n: counts?.sealed },
    { to: '/sorteios', label: 'Sorteios' },
  ]
  const enter = (d: number) => (reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease: EASE } })
  return (
    <section ref={section} aria-labelledby="hero-title" className="hero relative overflow-hidden">
      <div aria-hidden className="hero-backdrop pointer-events-none absolute inset-0 -z-10" />
      <div className="shell relative grid grid-cols-1 items-center gap-x-10 pt-6 pb-10 sm:pt-10 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:pt-14 lg:pb-20">
        <div className="relative z-10 min-w-0">
          <motion.p {...enter(0)} className="inline-flex items-center gap-2 text-[12.5px] font-semibold tracking-[0.16em] text-accent-text uppercase">
            <span aria-hidden className="h-px w-8 bg-accent/70" /> Pokémon TCG · Curitiba/PR
          </motion.p>
          <motion.h1 {...enter(0.06)} id="hero-title" className="mt-4 text-[clamp(2.35rem,calc(1.2rem+4.6vw),5.1rem)] leading-[0.95] tracking-[-0.025em] text-balance">
            A carta que falta na sua coleção{' '}
            <span className="hero-accent relative inline-block text-accent-text">
              pode estar aqui.
              <svg aria-hidden viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-[0.14em] left-0 h-[0.16em] w-full text-gold">
                <path d="M2 10 C 70 2, 160 2, 298 8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" fill="none" />
              </svg>
            </span>
          </motion.h1>
          <motion.p {...enter(0.12)} className="mt-3 max-w-[34rem] sm:mt-5 text-[clamp(1rem,calc(0.92rem+0.35vw),1.2rem)] leading-relaxed text-muted">
            Cartas avulsas e produtos selados do estoque da Gimmy Cards.<span className="max-sm:hidden"> Monte o carrinho e combine a compra com a gente pelo WhatsApp.</span>
          </motion.p>

          {/* phones and tablets: the case sits between the text and the search */}
          {!wide && (
            <div className="relative -mx-2 mt-4 sm:mt-6">
              <Showcase items={featured} loading={loading} compact />
            </div>
          )}

          <motion.div {...enter(0.18)} className="relative z-10 -mt-8 max-w-xl sm:-mt-12 lg:mt-8">
            <HeroSearch />
          </motion.div>
          <motion.nav {...enter(0.24)} aria-label="Atalhos do catálogo" className="mt-5 flex flex-wrap gap-x-1 gap-y-1 pr-16 lg:pr-0">
            {links.map((l) => (
              <Link key={l.to} to={l.to} className="group inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[14.5px] font-semibold text-muted transition-colors first:-ml-3 hover:bg-ink/[.06] hover:text-ink">
                {l.label}
                {!!l.n && <span className="tabular rounded-full bg-surface-2 px-1.5 text-[12px] text-subtle">{l.n}</span>}
                <ArrowRight aria-hidden className="size-3.5 -translate-x-0.5 opacity-60 transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </motion.nav>
        </div>
        {wide && (
          <div className="relative">
            <Showcase items={featured} loading={loading} />
          </div>
        )}
      </div>
    </section>
  )
}
