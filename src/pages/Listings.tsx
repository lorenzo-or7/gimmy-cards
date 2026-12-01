/** Marketplace listings (admin): what is public, at which price, and with stock or not. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Eye, EyeOff, Star } from 'lucide-react'
import { useToast } from '@/app/providers'
import { CardImage, ConditionTag } from '@/components/cards/CardVisuals'
import { FilterTabs, PageTitle } from '@/components/layout/Panels'
import { Badge, Button, ButtonLink, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { catalogImage, dateTime, money, sealedLabel } from '@/lib/format'
import type { Listing } from '@/lib/types'

type Tab = 'all' | 'published' | 'hidden' | 'empty'

export default function Listings() {
  const toast = useToast()
  const q = useQuery('listings', () => api.listings(), { live: { topic: 'any' } })
  const [tab, setTab] = useState<Tab>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const all = q.data ?? []
  const count = (t: Tab) => all.filter((l) => match(l, t)).length
  const items = all.filter((l) => match(l, tab))

  const toggle = async (l: Listing) => {
    setBusy(l.id)
    try {
      await api.setPublished(l.id, !l.published)
      toast({ kind: 'success', title: l.published ? 'Anúncio retirado' : 'Anúncio publicado', body: l.published ? 'O item continua no estoque.' : undefined })
      void q.reload()
    } catch (e) {
      toast({ kind: 'error', title: errorMessage(e) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageTitle
        title="Anúncios"
        action={<ButtonLink to="/" variant="outline" target="_blank" icon={<ExternalLink className="size-4" />}>Abrir marketplace</ButtonLink>}
      >
        O preço anunciado é público e fica separado do custo. Para anunciar um item, abra o item no estoque e use “Anunciar”.
      </PageTitle>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: 'Todos', count: count('all') },
            { value: 'published', label: 'No marketplace', count: count('published') },
            { value: 'empty', label: 'Sem estoque', count: count('empty') },
            { value: 'hidden', label: 'Ocultos', count: count('hidden') },
          ]}
        />
        <Link to="/estoque?anuncio=no" className="text-[14px] font-semibold text-accent-text hover:underline">Itens em estoque sem anúncio</Link>
      </div>
      {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
      {q.loading && !q.data ? (
        <div className="grid gap-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState title={all.length ? 'Nada nesta aba' : 'Nenhum anúncio ainda'} mascot="sleeping" action={<ButtonLink to="/estoque?anuncio=no">Escolher itens para anunciar</ButtonLink>}>
          Itens sem anúncio continuam no estoque e não aparecem para o público.
        </EmptyState>
      ) : (
        <ul className="grid gap-2.5">
          {items.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 rounded-[18px] border border-line bg-surface/85 p-3">
              <CardImage path={catalogImage(l.card)} alt="" fit={l.card.kind === 'sealed' ? 'contain' : 'cover'} className="h-16 w-12 shrink-0 rounded-md" />
              <Link to={`/estoque/${l.card_id}`} className="min-w-0 flex-1 basis-48">
                <span className="block truncate font-semibold hover:text-accent-text">{l.card.name}</span>
                <span className="block truncate text-[12.5px] text-subtle">
                  {l.card.kind === 'sealed' ? sealedLabel(l.card.sealed_category) : [l.card.collection, l.card.card_number].filter(Boolean).join(' · ')} · {l.updated_by_name ?? '—'}, {dateTime(l.updated_at)}
                </span>
              </Link>
              {l.card.kind === 'card' && <ConditionTag value={l.condition} />}
              <span className="tabular w-24 text-right text-[16px] font-bold">{money(l.price)}</span>
              <span className="tabular w-24 text-right text-[13px] text-muted">{l.available} disp.</span>
              {l.featured && <Badge tone="accent"><Star aria-hidden className="size-3" /> Destaque</Badge>}
              <Badge tone={l.published ? (l.available ? 'success' : 'warning') : 'neutral'} dot>{l.published ? (l.available ? 'Publicado' : 'Sem estoque') : 'Oculto'}</Badge>
              <Button size="sm" variant="ghost" loading={busy === l.id} onClick={() => toggle(l)}>
                {l.published ? <EyeOff className="size-4" /> : <Eye className="size-4" />} {l.published ? 'Retirar' : 'Publicar'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function match(l: Listing, t: Tab) {
  if (t === 'published') return l.published && l.available > 0
  if (t === 'empty') return l.published && l.available === 0
  if (t === 'hidden') return !l.published
  return true
}
