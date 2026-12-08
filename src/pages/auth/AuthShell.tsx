import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBackend } from '@/app/providers'
import type { DemoAccount } from '@/lib/backend'
import { Lock } from 'lucide-react'
import { Logo, ThemeToggle } from '@/components/layout/Chrome'
import { asset } from '@/lib/paths'

/**
 * Private sign-in. Brand panel (atmosphere + waving dragon) beside a focused
 * form. There is no public sign-up: accounts are created by the team.
 */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="min-h-dvh px-4 py-6 sm:py-10">
      <div className="mx-auto flex max-w-[1080px] items-center justify-between pb-6">
        <Logo size="sm" />
        <ThemeToggle variant="icon" />
      </div>
      <main className="mx-auto grid max-w-[1080px] overflow-hidden rounded-[32px] border border-line-strong bg-bg-elevated shadow-pop lg:min-h-[600px] lg:grid-cols-[1fr_1.05fr]">
        <aside className="relative hidden overflow-hidden border-r border-line lg:flex lg:flex-col lg:justify-between lg:p-10">
          <div aria-hidden className="absolute inset-0 bg-cover bg-center opacity-60 [mask-image:linear-gradient(160deg,black_20%,transparent_85%)]" style={{ backgroundImage: `url(${asset('/brand/atmosfera.webp')})` }} />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-bg-elevated via-bg-elevated/40 to-transparent" />
          <div className="relative">
            <p className="t-eyebrow">Gestão Gimmy Cards</p>
            <p className="mt-3 max-w-sm text-[2.1rem] leading-[1.06] font-bold">Estoque, vendas e lucro no mesmo lugar.</p>
          </div>
          <img src={asset('/mascot/acenando.webp')} alt="" aria-hidden width={894} height={1248} className="mascot-wave relative mx-auto my-6 h-auto w-[200px] select-none" draggable={false} />
          <p className="relative flex items-center gap-2 text-[14px] text-muted">
            <Lock aria-hidden className="size-4 text-accent-text" /> Área restrita à equipe. Cada operação fica registrada com o seu nome.
          </p>
        </aside>
        <div className="flex flex-col justify-center p-6 sm:p-10">
          <div className="mx-auto w-full max-w-[380px]">
            <h1 className="text-[2rem] leading-tight font-bold">{title}</h1>
            {subtitle && <div className="mt-2 text-[15px] text-muted">{subtitle}</div>}
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-5 text-center text-[15px] text-muted">{footer}</div>}
            <p className="mt-8 text-center text-[13px] text-subtle">
              <Link to="/" className="underline-offset-2 hover:text-ink hover:underline">Voltar à loja</Link>
              <span aria-hidden className="mx-2">·</span>
              <Link to="/privacidade" className="underline-offset-2 hover:text-ink hover:underline">Política de privacidade</Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}

export function DemoAccounts({ onDone }: { onDone(): void }) {
  const backend = useBackend()
  const [list, setList] = useState<DemoAccount[]>([])
  useEffect(() => {
    if (backend.auth.demoAccounts) void backend.auth.demoAccounts().then(setList)
  }, [backend])
  if (backend.mode !== 'demo' || !list.length) return null
  return (
    <div className="mt-6 rounded-2xl border border-gold/40 bg-gold-soft p-4">
      <p className="text-sm font-semibold text-gold-text">Modo demonstração · dados fictícios</p>
      <p className="mt-0.5 text-[13px] text-muted">Entrar sem senha como:</p>
      <div className="mt-3 grid gap-2">
        {list.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={async () => {
              await backend.auth.signInAs!(a.id)
              onDone()
            }}
            className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-left hover:border-accent"
          >
            <span className="block text-[15px] font-medium">{a.label.replace(/^\d · /, '')}</span>
            <span className="block text-[13px] text-subtle">{a.description}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export const authLink = (to: string, label: string) => (
  <Link to={to} className="font-semibold text-accent-text hover:underline">
    {label}
  </Link>
)
