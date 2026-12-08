/**
 * Public marketplace shell. Same navbar language approved in V5 (floating
 * glass capsule with the logo centred, bottom bar on phones), now pointing
 * to the store. No admin data is loaded here.
 */
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUpRight, BookOpen, Gift, Home, LockKeyhole, MessageCircle, Package, ShoppingBag, X } from 'lucide-react'
import { useBackend } from '@/app/providers'
import { Logo, ThemeToggle } from '@/components/layout/Chrome'
import { ErrorBoundary } from '@/components/layout/ErrorBoundary'
import { cx, Spinner } from '@/components/ui'
import { useContact } from '@/hooks/useContact'
import { useCart, waUrl, type Contact } from '@/lib/store'
import { asset } from '@/lib/paths'

function useScrolled(y = 8) {
  const [s, setS] = useState(false)
  useEffect(() => {
    const on = () => setS(window.scrollY > y)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [y])
  return s
}

function NavItem({ to, end, children }: { to: string; end?: boolean; children: string }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('relative inline-flex h-10 items-center rounded-full px-3.5 text-[15px] font-medium transition-colors xl:px-4', isActive ? 'text-ink' : 'text-muted hover:text-ink')}>
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="store-nav-pill" aria-hidden className="absolute inset-0 rounded-full bg-ink/[.07]" transition={{ type: 'spring', stiffness: 480, damping: 40 }} />}
          <span className="relative">{children}</span>
        </>
      )}
    </NavLink>
  )
}

function CartButton({ compact }: { compact?: boolean }) {
  const { count } = useCart()
  return (
    <Link to="/carrinho" aria-label={`Carrinho, ${count} ${count === 1 ? 'item' : 'itens'}`} className={cx('relative inline-flex h-10 items-center gap-2 rounded-full transition-colors', compact ? 'w-10 justify-center hover:bg-ink/[.07]' : 'bg-accent pr-4 pl-3.5 font-semibold text-accent-ink active:scale-[.97]')}>
      <ShoppingBag aria-hidden className="size-[18px]" />
      {!compact && <span className="text-[14.5px]">Carrinho</span>}
      {count > 0 && (
        <span aria-hidden className={cx('tabular grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold', compact ? 'absolute -top-0.5 -right-0.5 bg-accent text-accent-ink' : 'bg-accent-ink text-accent')}>{count > 99 ? '99+' : count}</span>
      )}
    </Link>
  )
}

function StoreHeader() {
  const scrolled = useScrolled()
  const { whatsappUrl, follow } = useContact()
  return (
    <header className="safe-top fixed inset-x-0 top-0 z-50">
      <div className="shell hidden pt-3 lg:block">
        <nav aria-label="Principal" className="relative grid h-[68px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-3">
          <span aria-hidden className={cx('nav-glass absolute inset-0 -z-10 rounded-[24px] transition-[background-color,box-shadow] duration-300', scrolled && 'is-scrolled')} />
          <div className="flex min-w-0 items-center gap-0.5">
            <NavItem to="/" end>Início</NavItem>
            <NavItem to="/catalogo">Cartas</NavItem>
            <NavItem to="/selados">Selados</NavItem>
            <NavItem to="/sorteios">Sorteios</NavItem>
          </div>
          <Link to="/" aria-label="Gimmy Cards, página inicial" className="group relative mx-7 flex h-[68px] items-center justify-center rounded-2xl xl:mx-10">
            <Logo size="nav" className="transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-translate-y-px group-hover:scale-[1.035]" />
          </Link>
          <div className="flex min-w-0 items-center justify-end gap-1">
            <a href={whatsappUrl} onClick={follow(waUrl)} target="_blank" rel="noopener noreferrer" className="hidden h-10 items-center rounded-full px-3 text-[15px] font-medium text-muted hover:text-ink xl:inline-flex">Fale conosco</a>
            <ThemeToggle variant="icon" />
            <Link to="/entrar" aria-label="Área da equipe (login)" title="Área da equipe" className="grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-ink/[.07] hover:text-ink">
              <LockKeyhole aria-hidden className="size-[18px]" />
            </Link>
            <span className="ml-1"><CartButton /></span>
          </div>
        </nav>
      </div>
      <div className="relative flex h-16 items-center justify-between gap-3 px-4 lg:hidden">
        <span aria-hidden className={cx('absolute inset-0 -z-10 border-b border-line bg-bg/90 backdrop-blur-xl transition-opacity duration-300', scrolled ? 'opacity-100' : 'opacity-0')} />
        <Link to="/" aria-label="Gimmy Cards, página inicial"><Logo size="xs" /></Link>
        <div className="flex items-center gap-1">
          <ThemeToggle variant="icon" />
          <CartButton compact />
        </div>
      </div>
    </header>
  )
}

function StoreBottomNav() {
  const { count } = useCart()
  const items = [
    { to: '/', icon: Home, label: 'Início', end: true },
    { to: '/catalogo', icon: BookOpen, label: 'Cartas' },
    { to: '/selados', icon: Package, label: 'Selados' },
    { to: '/sorteios', icon: Gift, label: 'Sorteios' },
    { to: '/carrinho', icon: ShoppingBag, label: 'Carrinho', badge: count },
  ]
  return (
    <nav aria-label="Navegação inferior" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] lg:hidden">
      <ul className="glass mx-auto grid max-w-md grid-cols-5 rounded-[22px] border border-line-strong p-1.5 shadow-[0_18px_40px_-18px_rgb(0_0_0/.7)]">
        {items.map((i) => (
          <li key={i.to}>
            <NavLink to={i.to} end={i.end} className={({ isActive }) => cx('relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-[16px] text-[11.5px] font-semibold transition-colors', isActive ? 'text-accent-ink' : 'text-subtle hover:text-ink')}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="store-bottom-capsule" aria-hidden className="absolute inset-0 rounded-[16px] bg-accent" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                  <span className="relative">
                    <i.icon aria-hidden className="size-5" />
                    {!!i.badge && <span aria-hidden className="tabular absolute -top-1.5 -right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-gold px-1 text-[10px] font-bold text-[#0b1218]">{i.badge > 99 ? '99+' : i.badge}</span>}
                  </span>
                  <span className="relative">{i.label}{!!i.badge && <span className="sr-only"> ({i.badge})</span>}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Official brand marks (simplified single-path glyphs). */
export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm0 18.15c-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.24 8.24 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24 4.54 0 8.24 3.7 8.24 8.24 0 4.55-3.7 8.24-8.23 8.24Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.22.25-.86.85-.86 2.07 0 1.22.89 2.39 1.01 2.56.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  )
}
export function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.72 3.72 0 0 1-1.38-.9 3.72 3.72 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63c-.79.3-1.46.72-2.12 1.38A5.86 5.86 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.3.79.72 1.46 1.38 2.12a5.86 5.86 0 0 0 2.13 1.38c.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.86 5.86 0 0 0 2.12-1.38 5.86 5.86 0 0 0 1.38-2.12c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.86 5.86 0 0 0-1.38-2.13A5.86 5.86 0 0 0 19.86.63C19.1.33 18.22.13 16.95.07 15.67.01 15.26 0 12 0Zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.41-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88Z" />
    </svg>
  )
}

/** One floating contact button (bottom right) that opens WhatsApp and Instagram. */
export function FloatingContact() {
  const c = useContact()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  // steps aside while it would cover an element marked data-fab-avoid (e.g. the hero search on small phones)
  const [aside, setAside] = useState(false)
  useEffect(() => {
    let raf = 0
    const check = () => {
      raf = 0
      const b = btn.current?.getBoundingClientRect()
      if (!b) return
      const hit = [...document.querySelectorAll('[data-fab-avoid]')].some((el) => {
        const a = el.getBoundingClientRect()
        return !(a.right < b.left - 8 || a.left > b.right + 8 || a.bottom < b.top - 8 || a.top > b.bottom + 8)
      })
      setAside(hit)
    }
    const schedule = () => (raf ||= requestAnimationFrame(check))
    schedule()
    const t = setTimeout(schedule, 1200) // after the entrance animations
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(t)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [loc.pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        btn.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  if (loc.pathname === '/carrinho') return null // the cart already leads to WhatsApp
  const links = [
    { href: c.whatsappUrl, build: waUrl, label: 'WhatsApp', hint: c.whatsappDisplay, Icon: WhatsAppIcon, cls: 'bg-[#25d366] text-[#073b1d]' },
    { href: c.instagram, build: (x: Contact) => x.instagram, label: 'Instagram', hint: c.instagramHandle, Icon: InstagramIcon, cls: 'bg-[radial-gradient(circle_at_30%_110%,#fdf497_0%,#fd5949_45%,#d6249f_60%,#285aeb_90%)] text-white' },
  ]
  return (
    <div ref={ref} className={cx('fixed right-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2.5 transition-[opacity,transform] duration-300 lg:right-6 lg:bottom-6', aside && !open && 'pointer-events-none translate-y-3 opacity-0')} inert={aside && !open ? true : undefined}>
      <AnimatePresence>
        {open && (
          <motion.ul id="contact-menu" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }} className="flex flex-col items-end gap-2">
            {links.map((l, i) => (
              <motion.li key={l.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 * (links.length - i) }}>
                <a href={l.href} onClick={c.follow(l.build)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-full border border-line-strong bg-bg-elevated py-1.5 pr-1.5 pl-4 shadow-pop transition-transform hover:-translate-y-px">
                  <span className="text-right leading-tight">
                    <span className="block text-[14.5px] font-semibold">{l.label}</span>
                    <span className="block text-[12px] text-subtle">{l.hint}</span>
                  </span>
                  <span className={cx('grid size-11 place-items-center rounded-full', l.cls)}><l.Icon className="size-[22px]" /></span>
                  <span className="sr-only">(abre em nova aba)</span>
                </a>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="contact-menu"
        aria-label={open ? 'Fechar contatos' : 'Falar com a Gimmy Cards'}
        className="grid size-14 place-items-center rounded-full bg-ink text-bg shadow-pop ring-4 ring-bg/60 transition-transform active:scale-95"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={open ? 'x' : 'c'} initial={{ rotate: -45, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 45, opacity: 0 }} transition={{ duration: 0.16 }}>
            {open ? <X aria-hidden className="size-6" /> : <MessageCircle aria-hidden className="size-6" />}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  )
}

function DemoNotice() {
  const backend = useBackend()
  if (backend.mode !== 'demo') return null
  return (
    <p className="shell flex items-start justify-center gap-2 py-2 text-center text-[12.5px] leading-snug text-subtle">
      <span aria-hidden className="mt-[0.4em] size-1.5 shrink-0 rounded-full bg-gold" />
      <span><span className="font-semibold text-muted">Ambiente de demonstração</span> · dados fictícios<span className="max-sm:hidden">, salvos só neste navegador. O WhatsApp abre o número real da loja</span>.</span>
    </p>
  )
}

function StoreFooter() {
  const contact = useContact()
  const cols: { title: string; links: [string, string, ((x: Contact) => string)?][] }[] = [
    { title: 'Loja', links: [['Cartas avulsas', '/catalogo'], ['Produtos selados', '/selados'], ['Carrinho', '/carrinho']] },
    { title: 'Comunidade', links: [['Sorteios', '/sorteios'], ['Instagram', contact.instagram, (x: Contact) => x.instagram], ['WhatsApp', contact.whatsappUrl, waUrl]] },
    { title: 'Informações', links: [['Como comprar', '/#como-comprar'], ['Privacidade', '/privacidade'], ['Área da equipe', '/entrar']] },
  ]
  return (
    <footer className="relative mt-24 overflow-hidden border-t border-line pb-32 lg:pb-10">
      <div className="relative mx-auto max-w-[1320px] px-5 pt-14 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.25fr_2fr]">
          <div className="max-w-sm">
            <Logo size="md" />
            <p className="mt-5 text-[15px] leading-relaxed text-muted">Comunidade e loja de cartas colecionáveis em Curitiba/PR. Você escolhe aqui e combina a compra com a gente pelo WhatsApp.</p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {cols.map((c) => (
              <div key={c.title}>
                <p className="text-[13px] font-semibold tracking-[0.12em] text-subtle uppercase">{c.title}</p>
                <ul className="mt-4 space-y-3">
                  {c.links.map(([l, h, ext]) => (
                    <li key={l}>
                      {ext ? (
                        <a href={h} onClick={contact.follow(ext)} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-1 text-[15px] text-muted hover:text-ink">{l}<ArrowUpRight aria-hidden className="size-3.5" /><span className="sr-only">(abre em nova aba)</span></a>
                      ) : (
                        <Link to={h} className="text-[15px] text-muted transition-colors hover:text-ink">{l}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-6 border-t border-line pt-7 md:flex-row md:items-center md:justify-between">
          <p className="text-[14px] text-subtle">© {new Date().getFullYear()} Gimmy Cards · Preços sujeitos a confirmação pelo WhatsApp.</p>
          <a href="https://lorenzo-or7.github.io/" target="_blank" rel="noopener noreferrer" aria-label="Or7, idealizado e desenvolvido por Lorenzo Orsetti (abre em nova aba)" className="inline-flex items-center self-start rounded-xl p-1.5 opacity-80 transition-opacity hover:opacity-100 md:self-auto">
            <img src={asset('/brand/or7-assinatura.webp')} alt="Or7, idealizado e desenvolvido por Lorenzo Orsetti" width={720} height={102} className="h-auto w-[196px] sm:w-[220px]" loading="lazy" draggable={false} />
          </a>
        </div>
      </div>
    </footer>
  )
}

export default function StoreLayout() {
  const loc = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [loc.pathname])
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <a href="#conteudo" className="sr-only z-[100] rounded-xl bg-accent px-4 py-2 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Pular para o conteúdo</a>
      <StoreHeader />
      <div className="pt-16 lg:pt-[92px]"><DemoNotice /></div>
      <main id="conteudo">
        <ErrorBoundary resetKey={loc.pathname}>
          <Suspense fallback={<div className="pt-24"><Spinner /></div>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <StoreFooter />
      <StoreBottomNav />
      <FloatingContact />
    </div>
  )
}
