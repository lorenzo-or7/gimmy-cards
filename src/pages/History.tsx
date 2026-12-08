import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { PageTitle } from '@/components/layout/Panels'
import { Button, cx, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { dateTime, money } from '@/lib/format'
import { ACTION_LABEL, auditHref, describeAudit, ENTITY_LABEL } from '@/lib/labels'
import type { AuditEntry } from '@/lib/types'

const PAGE = 40
const FIELD: Record<string, string> = { name: 'Nome', pokemon: 'Pokémon', collection: 'Coleção', card_number: 'Número', language: 'Idioma', language_note: 'Idioma (outro)', description: 'Descrição', notes: 'Observações', condition: 'Condição', cost: 'Custo', status: 'Situação', front_path: 'Foto da frente', back_path: 'Foto do verso' }

export default function HistoryPage() {
  const [entity, setEntity] = useState('')
  const [actor, setActor] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(0)
  const team = useQuery('team', api.team)
  const q = useQuery(`audit:${entity}:${actor}:${from}:${to}:${page}`, () => api.audit({ entity, actor, from, to, limit: PAGE, offset: page * PAGE }), { live: { topic: 'any' } })
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / PAGE))
  const reset = (f: () => void) => (f(), setPage(0))

  return (
    <>
      <PageTitle title="Histórico">Tudo o que foi registrado, por quem e quando. Operações confirmadas nunca são apagadas: correções e cancelamentos aparecem aqui como novos registros.</PageTitle>
      <div className="mb-5 flex flex-wrap items-end gap-2">
        <label className="text-[13px] font-medium">
          Tipo
          <select value={entity} onChange={(e) => reset(() => setEntity(e.target.value))} className="mt-1 block h-10 rounded-xl border border-line-strong bg-surface px-3 text-[14px] font-normal">
            <option value="">Todos</option>
            {Object.entries(ENTITY_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="text-[13px] font-medium">
          Administrador
          <select value={actor} onChange={(e) => reset(() => setActor(e.target.value))} className="mt-1 block h-10 rounded-xl border border-line-strong bg-surface px-3 text-[14px] font-normal">
            <option value="">Todos</option>
            {team.data?.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          </select>
        </label>
        <label className="text-[13px] font-medium">
          De
          <input type="date" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} className="mt-1 block h-10 rounded-xl border border-line-strong bg-surface px-2 text-[14px] font-normal" />
        </label>
        <label className="text-[13px] font-medium">
          Até
          <input type="date" value={to} onChange={(e) => reset(() => setTo(e.target.value))} className="mt-1 block h-10 rounded-xl border border-line-strong bg-surface px-2 text-[14px] font-normal" />
        </label>
        {(entity || actor || from || to) && <Button variant="ghost" size="sm" onClick={() => reset(() => (setEntity(''), setActor(''), setFrom(''), setTo('')))}>Limpar</Button>}
        {q.data && <p className="tabular ml-auto text-[13px] text-subtle">{q.data.total} registros</p>}
      </div>
      {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
      {q.loading && !q.data ? (
        <Skeleton className="h-96" />
      ) : !q.data?.items.length ? (
        <EmptyState title="Nenhum registro com esses filtros" mascot="confused" />
      ) : (
        <ol className="overflow-hidden rounded-[20px] border border-line bg-surface/85 shadow-soft">
          {q.data.items.map((a) => <Entry key={a.id} a={a} />)}
        </ol>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-[14px] text-subtle">
          <span className="tabular">Página {page + 1} de {pages}</span>
          <span className="flex gap-1.5">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
            <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Próxima</Button>
          </span>
        </div>
      )}
    </>
  )
}

function Entry({ a }: { a: AuditEntry }) {
  const [open, setOpen] = useState(false)
  const href = auditHref(a)
  const before = (a.data.before ?? null) as Record<string, unknown> | null
  const after = (a.data.after ?? null) as Record<string, unknown> | null
  const diff = before && after ? Object.keys(after).filter((k) => k !== 'id' && JSON.stringify(after[k]) !== JSON.stringify(before[k])) : []
  const fmt = (k: string, v: unknown) => (v === null || v === undefined || v === '' ? '—' : k.endsWith('_path') ? 'foto' : k === 'cost' ? money(Number(v)) : String(v))
  return (
    <li className="border-t border-line first:border-t-0">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3">
        <span className="min-w-0 flex-1 basis-64">
          <span className="block text-[14.5px] font-semibold">
            {ACTION_LABEL[a.action] ?? a.action}
            {a.label && (href ? <Link to={href} className="ml-1.5 font-medium text-accent-text hover:underline">{a.label}</Link> : <span className="ml-1.5 font-medium text-muted">{a.label}</span>)}
          </span>
          <span className="block text-[13px] text-muted">{describeAudit(a)}</span>
        </span>
        <span className="text-right text-[12.5px] text-subtle">
          <span className="block font-medium text-ink">{a.actor ?? 'sistema'}</span>
          <time dateTime={a.created_at}>{dateTime(a.created_at)}</time>
        </span>
        {diff.length > 0 && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] font-semibold text-accent-text hover:bg-accent-soft">
            Antes e depois <ChevronDown aria-hidden className={cx('size-3.5 transition-transform', open && 'rotate-180')} />
          </button>
        )}
      </div>
      {open && (
        <table className="mx-4 mb-3 w-[calc(100%-2rem)] text-[13px]">
          <thead className="text-left text-subtle"><tr><th className="py-1 font-medium">Campo</th><th className="py-1 font-medium">Antes</th><th className="py-1 font-medium">Depois</th></tr></thead>
          <tbody>
            {diff.map((k) => (
              <tr key={k} className="border-t border-line">
                <td className="py-1.5 pr-3 text-muted">{FIELD[k] ?? k}</td>
                <td className="py-1.5 pr-3 text-danger line-through decoration-1">{fmt(k, before![k])}</td>
                <td className="py-1.5">{fmt(k, after![k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  )
}
