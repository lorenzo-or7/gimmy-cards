import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw, ShieldCheck, UserMinus, UserPlus } from 'lucide-react'
import { useAuth, useBackend, useToast } from '@/app/providers'
import { ThemeToggle } from '@/components/layout/Chrome'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { Badge, Button, ConfirmDialog, Field, Input, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { dateOnly } from '@/lib/format'
import { phoneDisplay } from '@/lib/store'
import type { TeamMember } from '@/lib/types'

export default function SettingsPage() {
  return (
    <>
      <PageTitle title="Configurações" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Team />
        <div className="space-y-5">
          <Account />
          <StoreContact />
          <Panel title="Aparência">
            <div className="flex items-center justify-between gap-4">
              <p className="text-[14px] text-muted">Tema claro ou escuro. A escolha fica salva neste aparelho.</p>
              <ThemeToggle />
            </div>
          </Panel>
          <Panel title="Privacidade">
            <p className="text-[14px] text-muted">O sistema guarda só o necessário: nome e e-mail dos administradores e o registro de quem fez cada operação.</p>
            <Link to="/privacidade" className="mt-3 inline-block text-[14px] font-semibold text-accent-text hover:underline">Ler a política de privacidade</Link>
          </Panel>
          <Demo />
        </div>
        <Rules />
      </div>
    </>
  )
}

function Team() {
  const backend = useBackend()
  const toast = useToast()
  const q = useQuery('team', api.team)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [revoke, setRevoke] = useState<TeamMember | null>(null)
  const grant = async () => {
    if (!email.includes('@')) return toast({ kind: 'error', title: 'Informe um e-mail válido.' })
    setBusy(true)
    try {
      await api.grantAccess(email.trim())
      toast({ kind: 'success', title: 'Acesso liberado', body: email })
      setEmail('')
      q.reload()
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }
  const doRevoke = async () => {
    setBusy(true)
    try {
      await api.revokeAccess(revoke!.id)
      toast({ kind: 'success', title: 'Acesso removido' })
      setRevoke(null)
      q.reload()
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title="Equipe" className="lg:row-span-2">
      <p className="mb-4 flex gap-2 text-[14px] text-muted">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" />
        Todos os administradores têm as mesmas permissões. Cada operação fica registrada com o nome de quem fez.
      </p>
      {q.loading && !q.data ? (
        <Skeleton className="h-40" />
      ) : (
        <ul className="-mx-2 divide-y divide-line">
          {q.data?.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-2 py-3">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-[13px] font-bold text-[#0b1218]">{m.full_name.split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-semibold">{m.full_name}{m.is_me && <Badge tone="accent">você</Badge>}</span>
                <span className="block truncate text-[12.5px] text-subtle">{m.email} · {m.operations} operações · desde {dateOnly(m.created_at)}</span>
              </span>
              {!m.is_me && (
                <button type="button" onClick={() => setRevoke(m)} aria-label={`Remover acesso de ${m.full_name}`} title="Remover acesso" className="grid size-9 place-items-center rounded-[10px] border border-line-strong text-muted hover:border-danger/40 hover:bg-danger-soft hover:text-danger">
                  <UserMinus className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 rounded-2xl border border-line bg-surface-2/50 p-4">
        <p className="font-semibold">Adicionar administrador</p>
        <p className="mt-1 text-[13px] text-muted">
          {backend.mode === 'demo'
            ? 'Na demonstração, use o e-mail visitante@demo.gimmy (conta já criada, sem acesso).'
            : 'Não há cadastro público. Convide a pessoa pelo painel do Supabase (Authentication → Invite user) e depois libere o acesso aqui pelo e-mail.'}
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="novo-admin" className="sr-only">E-mail da pessoa</label>
          <Input id="novo-admin" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com" className="h-11" />
          <Button loading={busy} onClick={grant}><UserPlus className="size-4" /> Liberar acesso</Button>
        </div>
      </div>
      <ConfirmDialog
        open={!!revoke}
        onClose={() => setRevoke(null)}
        onConfirm={doRevoke}
        title={`Remover o acesso de ${revoke?.full_name}?`}
        description="A pessoa deixa de ver o estoque e as finanças. O histórico de operações dela é mantido."
        confirmLabel="Remover acesso"
        tone="danger"
        loading={busy}
      />
    </Panel>
  )
}

function Account() {
  const { profile, refreshProfile } = useAuth()
  const backend = useBackend()
  const toast = useToast()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState<'name' | 'pass' | null>(null)
  useEffect(() => setName(profile?.full_name ?? ''), [profile])
  const saveName = async () => {
    setBusy('name')
    try {
      await api.updateMe(name.trim(), profile?.whatsapp ?? '')
      await refreshProfile()
      toast({ kind: 'success', title: 'Nome atualizado' })
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(null)
    }
  }
  const savePass = async () => {
    if (pass.length < 8) return toast({ kind: 'error', title: 'A senha precisa de pelo menos 8 caracteres.' })
    setBusy('pass')
    try {
      await backend.auth.updatePassword(pass)
      setPass('')
      toast({ kind: 'success', title: 'Senha alterada' })
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(null)
    }
  }
  return (
    <Panel title="Minha conta">
      <p className="mb-4 text-[14px] text-muted">{profile?.email}</p>
      <div className="grid gap-4">
        <div className="flex items-end gap-2">
          <Field label="Nome exibido" className="flex-1">{(p) => <Input id={p.id} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="h-11" />}</Field>
          <Button variant="outline" loading={busy === 'name'} disabled={name.trim().length < 2 || name.trim() === profile?.full_name} onClick={saveName}>Salvar</Button>
        </div>
        <div className="flex items-end gap-2">
          <Field label="Nova senha" className="flex-1">{(p) => <Input id={p.id} type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} className="h-11" />}</Field>
          <Button variant="outline" loading={busy === 'pass'} disabled={!pass} onClick={savePass}>Alterar</Button>
        </div>
      </div>
    </Panel>
  )
}

function Demo() {
  const backend = useBackend()
  const [open, setOpen] = useState(false)
  if (backend.mode !== 'demo') return null
  return (
    <Panel title="Dados de demonstração">
      <p className="text-[14px] text-muted">Os dados desta demonstração são fictícios e ficam só neste navegador. Restaurar apaga tudo o que foi registrado aqui e recria o exemplo original.</p>
      <Button variant="danger" className="mt-4" onClick={() => setOpen(true)}><RotateCcw className="size-4" /> Restaurar dados fictícios</Button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} onConfirm={() => void backend.demo!.reset()} title="Restaurar dados fictícios?" description="Tudo o que foi registrado nesta demonstração será apagado deste navegador." confirmLabel="Restaurar" tone="danger" />
    </Panel>
  )
}

function Rules() {
  return (
    <Panel title="Como o sistema calcula" className="lg:col-span-2">
      <dl className="grid gap-5 text-[14px] sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Lucro de uma venda', 'Valor da venda − custo exato das unidades vendidas − despesas ligadas à venda. Ex.: comprou por R$ 80, vendeu por R$ 130, pagou R$ 10 de taxa → lucro de R$ 40.'],
          ['Lucro do período', 'Receita das vendas − custo das cartas vendidas − todas as despesas do período − baixas (perdas) + dinheiro recebido em trocas acima do custo.'],
          ['Compra de estoque', 'É saída de caixa na hora, mas não é despesa: o valor fica como investimento em estoque e só entra no lucro quando a carta for vendida.'],
          ['Trocas', 'Custo das cartas entregues + dinheiro pago − dinheiro recebido vira o custo das cartas recebidas, dividido pelo valor atribuído a cada uma. Valorização estimada não é lucro.'],
          ['Venda parcial', 'Cada unidade tem custo próprio. Quando os custos são diferentes, o sistema pede para escolher quais unidades saem; nunca escolhe sozinho.'],
          ['Correções', 'Nada confirmado é apagado. Vendas, compras e despesas são canceladas com estorno na mesma data, e o histórico guarda o antes e o depois.'],
        ].map(([t, d]) => (
          <div key={t}>
            <dt className="font-semibold">{t}</dt>
            <dd className="mt-1 text-muted">{d}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

/** Contacts shown in the marketplace (WhatsApp of the cart and the floating button, Instagram). */
function StoreContact() {
  const toast = useToast()
  const q = useQuery('store:contact', api.storeContact)
  const [wa, setWa] = useState('')
  const [ig, setIg] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (q.data) {
      setWa(phoneDisplay(q.data.whatsapp))
      setIg(q.data.instagram)
    }
  }, [q.data])
  const save = async () => {
    setErr(null)
    setBusy(true)
    try {
      await api.updateContact({ whatsapp: wa, instagram: ig.trim() })
      toast({ kind: 'success', title: 'Contatos atualizados', body: 'O marketplace já usa os novos dados.' })
      void q.reload()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title="Contatos da loja">
      <p className="mb-4 text-[14px] text-muted">Usados no carrinho, no botão flutuante e no rodapé do marketplace.</p>
      {q.loading && !q.data ? (
        <Skeleton className="h-28" />
      ) : (
        <div className="grid gap-4">
          <Field label="WhatsApp (com DDI e DDD)">{(p) => <Input id={p.id} inputMode="tel" autoComplete="off" value={wa} onChange={(e) => setWa(e.target.value)} placeholder="+55 41 99132-1991" className="h-11" />}</Field>
          <Field label="Instagram (link do perfil)">{(p) => <Input id={p.id} inputMode="url" autoComplete="off" value={ig} onChange={(e) => setIg(e.target.value)} placeholder="https://www.instagram.com/gimmycards/" className="h-11" />}</Field>
          {err && <p role="alert" className="rounded-2xl bg-danger-soft p-3 text-[14px] text-danger">{err}</p>}
          <div><Button loading={busy} onClick={save}>Salvar contatos</Button></div>
        </div>
      )}
    </Panel>
  )
}
