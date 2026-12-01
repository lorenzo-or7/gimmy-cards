import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeftRight, BarChart3, ChevronsLeft, ChevronsRight, ExternalLink, History, Layers, LayoutGrid, LogOut, Menu, PackagePlus, Plus, Receipt, Settings,
  ShoppingBag, ShoppingCart, Store, Wallet, X, Zap,
} from 'lucide-react'
import { useAuth, useBackend } from '@/app/providers'
import { DemoBar, Logo, ThemeToggle, useDismiss } from '@/components/layout/Chrome'
import { ErrorBoundary } from '@/components/layout/ErrorBoundary'
import { cx, Spinner } from '@/components/ui'

type Item = { to: string; icon: typeof Layers; label: string; end?: boolean }
const GROUPS: { label: string | null; items: Item[] }[] = [
  {
    label: null,
    items: [
      { to: '/painel', icon: LayoutGrid, label: 'Visão geral', end: true },
      { to: '/entrada-rapida', icon: Zap, label: 'Entrada rápida' },
    ],
  },
  {
    label: 'Operação',
    items: [
      { to: '/estoque', icon: Layers, label: 'Estoque' },
      { to: '/vendas', icon: ShoppingBag, label: 'Vendas' },
      { to: '/aquisicoes', icon: ArrowLeftRight, label: 'Aquisições e trocas' },
      { to: '/despesas', icon: Wallet, label: 'Despesas' },
      { to: '/anuncios', icon: Store, label: 'Anúncios' },
    ],
  },
  {
    label: 'Análise',
    items: [
      { to: '/relatorios', icon: BarChart3, label: 'Relatórios' },
      { to: '/historico', icon: History, label: 'Histórico' },
    ],
  },
]
const SETTINGS: Item = { to: '/configuracoes', icon: Settings, label: 'Configurações' }
const ALL = [...GROUPS.flatMap((g) => g.items), SETTINGS]

/** Everything an admin can register, in order of daily use. */
export const QUICK_ACTIONS = [
  { to: '/entrada-rapida', icon: Zap, label: 'Entrada rápida', hint: 'Código da carta, condição e custo' },
  { to: '/vendas/nova', icon: ShoppingBag, label: 'Registrar venda', hint: 'Tira do estoque e calcula o lucro' },
  { to: '/aquisicoes/troca', icon: ArrowLeftRight, label: 'Registrar troca', hint: 'Cartas, selados e dinheiro' },
  { to: '/estoque/selado/novo', icon: PackagePlus, label: 'Produto selado', hint: 'ETB, booster box, blister…' },
  { to: '/aquisicoes/compra', icon: ShoppingCart, label: 'Compra com várias cartas', hint: 'Lote com cadastro completo' },
  { to: '/despesas?nova=1', icon: Receipt, label: 'Lançar despesa', hint: 'Envios, produtos e outros gastos' },
]

const initialsOf = (name = '') => name.split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase()

function NavList({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?(): void }) {
  const link = (n: Item) => (
    <NavLink
      key={n.to}
      to={n.to}
      end={n.end}
      onClick={onNavigate}
      title={collapsed ? n.label : undefined}
      className={({ isActive }) =>
        cx(
          'group relative flex h-10 items-center gap-3 rounded-[12px] text-[14.5px] font-medium transition-colors',
          collapsed ? 'justify-center' : 'px-3',
          isActive ? 'bg-surface text-ink shadow-[0_6px_16px_-10px_rgb(0_0_0/.55)] ring-1 ring-line-strong' : 'text-muted hover:bg-surface-2/70 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-accent" />}
          <n.icon aria-hidden className={cx('size-[18px] shrink-0', isActive && 'text-accent-text')} />
          {collapsed ? <span className="sr-only">{n.label}</span> : <span className="flex-1 truncate">{n.label}</span>}
        </>
      )}
    </NavLink>
  )
  return (
    <nav aria-label="Principal" className="flex flex-1 flex-col gap-5">
      {GROUPS.map((g, i) => (
        <div key={i}>
          {g.label &&
            (collapsed ? (
              <div aria-hidden className="mx-auto mb-2 h-px w-6 bg-line-strong" />
            ) : (
              <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-[0.14em] text-subtle uppercase">{g.label}</p>
            ))}
          <div className="space-y-0.5">{g.items.map(link)}</div>
        </div>
      ))}
      <div className="mt-auto">{link(SETTINGS)}</div>
    </nav>
  )
}

function UserCard({ collapsed }: { collapsed?: boolean }) {
  const { profile } = useAuth()
  const backend = useBackend()
  const nav = useNavigate()
  return (
    <div className={cx('mt-4 rounded-2xl border border-line bg-bg/40', collapsed ? 'p-1.5' : 'p-2.5')}>
      <div className={cx('flex items-center gap-2.5', collapsed && 'flex-col')}>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-[12px] font-bold text-[#0b1218]">{initialsOf(profile?.full_name)}</span>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold">{profile?.full_name}</p>
            <p className="truncate text-[12px] text-subtle">Administrador</p>
          </div>
        )}
        <button
          type="button"
          onClick={async () => {
            await backend.auth.signOut()
            nav('/entrar', { replace: true })
          }}
          aria-label="Sair da conta"
          title="Sair"
          className="grid size-9 shrink-0 place-items-center rounded-[10px] text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <LogOut aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  )
}

function QuickMenu() {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname, loc.search])
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex h-10 items-center gap-2 rounded-full bg-accent pr-4 pl-3 text-[14px] font-semibold text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/.35)] transition-transform active:scale-[.97]"
      >
        <Plus aria-hidden className={cx('size-4 transition-transform duration-200', open && 'rotate-45')} /> Registrar
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="absolute top-12 right-0 z-50 w-[19rem] origin-top-right rounded-2xl border border-line-strong bg-bg-elevated p-1.5 shadow-pop"
          >
            {QUICK_ACTIONS.map((a) => (
              <Link key={a.to} role="menuitem" to={a.to} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2 focus-visible:bg-surface-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent-text">
                  <a.icon aria-hidden className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-semibold">{a.label}</span>
                  <span className="block text-[12.5px] text-subtle">{a.hint}</span>
                </span>
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Mobile: four destinations + a central "Registrar" sheet; the rest lives in "Mais". */
function MobileNav() {
  const [sheet, setSheet] = useState<null | 'add' | 'more'>(null)
  const loc = useLocation()
  useEffect(() => setSheet(null), [loc.pathname, loc.search])
  const tab = (to: string, Icon: typeof Layers, label: string, end?: boolean) => (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1 text-[11px] font-medium', isActive ? 'text-accent-text' : 'text-subtle')}>
      <Icon aria-hidden className="size-[22px]" />
      {label}
    </NavLink>
  )
  const more = ALL.filter((n) => !['/painel', '/entrada-rapida', '/estoque'].includes(n.to))
  return (
    <>
      <nav aria-label="Navegação inferior" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 lg:hidden">
        <div className="mx-auto flex max-w-lg items-stretch">
          {tab('/painel', LayoutGrid, 'Início', true)}
          {tab('/estoque', Layers, 'Estoque')}
          <div className="flex flex-1 justify-center">
            <button type="button" onClick={() => setSheet('add')} aria-label="Registrar operação" aria-expanded={sheet === 'add'} className="-mt-5 grid size-14 place-items-center rounded-full bg-accent text-accent-ink shadow-pop ring-4 ring-bg active:scale-95">
              <Plus aria-hidden className="size-6" />
            </button>
          </div>
          {tab('/entrada-rapida', Zap, 'Entrada')}
          <button type="button" onClick={() => setSheet('more')} aria-expanded={sheet === 'more'} className={cx('flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1 text-[11px] font-medium', more.some((m) => loc.pathname.startsWith(m.to)) ? 'text-accent-text' : 'text-subtle')}>
            <Menu aria-hidden className="size-[22px]" />
            Mais
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {sheet && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(null)} className="fixed inset-0 z-50 bg-scrim lg:hidden" />
            <motion.div
              role="dialog"
              aria-label={sheet === 'add' ? 'Registrar operação' : 'Mais opções'}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 420, damping: 40 }}
              className="safe-bottom fixed inset-x-0 bottom-0 z-50 rounded-t-[28px] border-t border-line-strong bg-bg-elevated px-3 pt-3 pb-4 lg:hidden"
            >
              <div className="mb-2 flex items-center justify-between px-2">
                <p className="text-[17px] font-semibold">{sheet === 'add' ? 'Registrar' : 'Mais'}</p>
                <button type="button" onClick={() => setSheet(null)} aria-label="Fechar" className="grid size-10 place-items-center rounded-full hover:bg-surface-2">
                  <X className="size-5" />
                </button>
              </div>
              <div className="grid gap-1">
                {(sheet === 'add' ? QUICK_ACTIONS : more).map((a) => (
                  <Link key={a.to} to={a.to} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-2">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
                      <a.icon aria-hidden className="size-[18px]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold">{a.label}</span>
                      {'hint' in a && <span className="block text-[13px] text-subtle">{a.hint as string}</span>}
                    </span>
                  </Link>
                ))}
              </div>
              {sheet === 'more' && (
                <>
                  <a href={import.meta.env.BASE_URL} target="_blank" rel="noopener" className="mt-1 flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-surface-2">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted"><ExternalLink aria-hidden className="size-[18px]" /></span>
                    <span className="text-[15px] font-semibold">Abrir marketplace</span>
                  </a>
                  <UserCard />
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}

const COLLAPSE_KEY = 'gimmy-sidebar'
const STICKY_BAR = ['/entrada-rapida', '/aquisicoes/troca']

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === 'collapsed'
    } catch {
      return false
    }
  })
  const loc = useLocation()
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? 'open' : 'collapsed')
      } catch {
        /* ignore */
      }
      return !c
    })
  const current = ALL.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))
  useEffect(() => {
    document.title = current ? `${current.label} · Gimmy Cards` : 'Gimmy Cards · Gestão'
  }, [current])
  return (
    <div className="relative min-h-dvh">
      <a href="#conteudo" className="sr-only z-[100] rounded-xl bg-accent px-4 py-2 font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Pular para o conteúdo
      </a>
      <aside
        aria-label="Menu lateral"
        className={cx(
          'fixed inset-y-3 left-3 z-40 hidden flex-col overflow-x-hidden overflow-y-auto rounded-[24px] border border-line-strong bg-bg-elevated py-3 shadow-pop transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] lg:flex',
          collapsed ? 'w-[76px] px-2' : 'w-[248px] px-3',
        )}
      >
        <Link to="/painel" className={cx('flex items-center gap-2.5 pt-1 pb-5', collapsed ? 'justify-center' : 'px-2')} aria-label="Gimmy Cards, visão geral">
          <Logo size={collapsed ? 'xs' : 'sm'} />
          {!collapsed && <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-bold tracking-[0.12em] text-accent-text uppercase">Gestão</span>}
        </Link>
        <NavList collapsed={collapsed} />
        <UserCard collapsed={collapsed} />
      </aside>

      <header className="safe-top sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-bg/92 px-4 lg:hidden">
        <Link to="/painel" aria-label="Gimmy Cards, visão geral" className="flex items-center gap-2">
          <Logo size="xs" />
          <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-bold tracking-[0.12em] text-accent-text uppercase">Gestão</span>
        </Link>
        <ThemeToggle variant="icon" />
      </header>

      <div className={cx('transition-[padding] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]', collapsed ? 'lg:pl-[92px]' : 'lg:pl-[264px]')}>
        <div className="mx-auto hidden max-w-[1320px] items-center justify-between gap-4 px-8 pt-5 pb-1 lg:flex">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              aria-pressed={collapsed}
              className="grid size-9 place-items-center rounded-[10px] border border-line-strong text-muted transition-colors hover:border-accent hover:text-ink"
            >
              {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
            </button>
            <p className="text-[14px] text-subtle">
              Gimmy Cards <span aria-hidden className="mx-1.5">/</span> <span className="font-medium text-ink">{current?.label ?? 'Gestão'}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href={import.meta.env.BASE_URL} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium text-muted hover:bg-surface-2 hover:text-ink">
              <Store aria-hidden className="size-4" /> Marketplace
            </a>
            <ThemeToggle />
            <QuickMenu />
          </div>
        </div>
        <main id="conteudo" className="mx-auto max-w-[1320px] px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-4 lg:pb-16">
          <ErrorBoundary resetKey={loc.pathname}>
            <Suspense fallback={<Spinner />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <MobileNav />
      {/* screens with a sticky action bar on phones keep the demo switch on desktop only */}
      <DemoBar className={cx('bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-3 lg:bottom-5 lg:left-auto lg:right-5', STICKY_BAR.some((p) => loc.pathname.startsWith(p)) && 'max-lg:hidden')} />
    </div>
  )
}
