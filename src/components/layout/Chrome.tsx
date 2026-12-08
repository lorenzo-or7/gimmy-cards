import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Moon, RotateCcw, Sun } from 'lucide-react'
import { useAuth, useBackend, useTheme, useToast } from '@/app/providers'
import { cx } from '@/components/ui'
import { asset } from '@/lib/paths'

/** Official logo, never stretched: width drives height via the intrinsic ratio (752×632). */
export function Logo({ className, size = 'md' }: { className?: string; size?: 'xs' | 'nav' | 'sm' | 'md' | 'lg' }) {
  const w = { xs: 60, nav: 66, sm: 76, md: 104, lg: 220 }[size]
  return (
    <img
      src={asset(size === 'lg' ? '/brand/gimmy-cards-logo.webp' : '/brand/gimmy-cards-logo-sm.webp')}
      alt="Gimmy Cards"
      width={w}
      height={Math.round(w * (632 / 752))}
      className={cx('block h-auto shrink-0 select-none', className)}
      draggable={false}
      style={{ width: w }}
    />
  )
}

/**
 * One control language for the site header: borderless 40px round buttons
 * that only gain a soft fill on hover/press. Focus keeps the global ring.
 */
export const HEADER_ICON_BTN =
  'relative grid size-10 shrink-0 place-items-center rounded-full text-muted transition-[background-color,color,transform] duration-200 hover:bg-ink/[.07] hover:text-ink active:scale-[.94] aria-expanded:bg-ink/[.07] aria-expanded:text-ink'

/**
 * Theme switch. `variant="icon"` is the header button (sun/moon swap);
 * the default pill track is kept for the admin top bar.
 */
export function ThemeToggle({ className, variant = 'switch' }: { className?: string; variant?: 'switch' | 'icon' }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  if (variant === 'icon')
    return (
      <button type="button" onClick={toggle} role="switch" aria-checked={!dark} aria-label={dark ? 'Mudar para tema claro' : 'Mudar para tema escuro'} title={dark ? 'Tema claro' : 'Tema escuro'} className={cx(HEADER_ICON_BTN, className)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={theme} aria-hidden initial={{ rotate: -60, scale: 0.5, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 60, scale: 0.5, opacity: 0 }} transition={{ duration: 0.2 }}>
            {dark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
          </motion.span>
        </AnimatePresence>
      </button>
    )
  return (
    <button
      type="button"
      onClick={toggle}
      role="switch"
      aria-checked={!dark}
      aria-label={dark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      className={cx('group relative flex h-9 w-[3.75rem] shrink-0 items-center rounded-full border border-line-strong bg-surface-2/80 p-[3px] transition-colors hover:border-accent/60', className)}
    >
      <span aria-hidden className="absolute inset-0 flex items-center justify-between px-2.5 text-subtle">
        <Moon className="size-3.5" />
        <Sun className="size-3.5" />
      </span>
      <span
        aria-hidden
        className={cx(
          'relative grid size-7 place-items-center rounded-full bg-ink text-bg shadow-[0_2px_8px_-2px_rgb(0_0_0/.4)] transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)]',
          !dark && 'translate-x-[1.5rem]',
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={theme} initial={{ rotate: -90, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: 0.4, opacity: 0 }} transition={{ duration: 0.22 }}>
            {dark ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  )
}


export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', h)
    document.addEventListener('keydown', k)
    return () => {
      document.removeEventListener('mousedown', h)
      document.removeEventListener('keydown', k)
    }
  }, [open, close])
  return ref
}

// ---------------------------------------------------------------------
// Demo badge — always visible in demo mode, never in production
// ---------------------------------------------------------------------
const cleanLabel = (s: string) => s.replace(/^\d · /, '')

export function DemoBar({ className }: { className?: string }) {
  const backend = useBackend()
  const { session, profile } = useAuth()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [accounts, setAccounts] = useState<{ id: string; label: string; description: string }[]>([])
  const reduce = useReducedMotion()
  const ref = useDismiss(open, () => setOpen(false))
  useEffect(() => {
    if (open && backend.auth.demoAccounts) void backend.auth.demoAccounts().then(setAccounts)
  }, [open, backend])
  if (backend.mode !== 'demo') return null
  return (
    <div ref={ref} className={cx('fixed z-[60]', className)}>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="absolute bottom-12 left-0 max-h-[70dvh] lg:right-0 lg:left-auto w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-3xl border border-gold/40 bg-bg-elevated p-4 shadow-pop"
          >
            <p className="font-semibold">Modo demonstração</p>
            <p className="mt-1 text-sm text-muted">
              Dados fictícios guardados só neste navegador, com as mesmas regras do banco de produção. Nada aqui é estoque real.
            </p>
            <p className="mt-4 mb-2 text-xs font-semibold tracking-[0.12em] text-subtle uppercase">Entrar como</p>
            <ul className="space-y-1">
              {accounts.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={async () => {
                      await backend.auth.signInAs!(a.id)
                      toast({ kind: 'info', title: `Agora você é: ${cleanLabel(a.label)}` })
                      setOpen(false)
                    }}
                    className={cx('w-full rounded-2xl px-3 py-2 text-left hover:bg-surface-2', session?.userId === a.id && 'bg-accent-soft')}
                  >
                    <span className="block text-[15px] font-medium">{cleanLabel(a.label)}</span>
                    <span className="block text-[13px] text-subtle">{a.description}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl px-3 py-2 text-sm font-medium text-danger hover:bg-danger-soft"
              onClick={() => confirm('Restaurar os dados fictícios? Tudo o que foi registrado nesta demonstração será apagado deste navegador.') && void backend.demo!.reset()}
            >
              <RotateCcw aria-hidden className="size-4" /> Restaurar dados de exemplo
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title="Trocar perfil ou restaurar os dados de exemplo"
        className="flex h-8 items-center gap-2 rounded-full border border-line-strong bg-bg-elevated/95 px-3 text-[12.5px] font-medium text-muted shadow-soft hover:text-ink"
      >
        <span aria-hidden className="size-1.5 rounded-full bg-gold" />
        Ambiente de demonstração{profile && <span className="max-sm:hidden"> · {profile.full_name.split(' ')[0]}</span>}
      </button>
    </div>
  )
}
