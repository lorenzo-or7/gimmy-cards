/** Marketplace home: search first, then what is in stock, raffles and how buying works. */
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, MessageCircle, ShoppingBag } from 'lucide-react'
import { Mascot } from '@/components/brand/Mascot'
import { cx, ErrorState } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { store } from '@/lib/api'
import { SEALED_CATEGORIES } from '@/lib/format'
import { useContact } from '@/hooks/useContact'
import { waUrl } from '@/lib/store'
import type { PublicItem } from '@/lib/types'
import { Hero } from './Hero'
import { RaffleGrid } from './Raffles'
import { ItemCard, ItemGridSkeleton } from './StoreBits'
import { WhatsAppIcon } from './StoreLayout'

const fmt = new Intl.NumberFormat('pt-BR')

function Section({ id, eyebrow, title, action, children, className }: { id: string; eyebrow: string; title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cx('shell py-14 lg:py-20', className)}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="t-eyebrow">{eyebrow}</p>
          <h2 id={id} className="mt-2 text-[clamp(1.75rem,calc(1.2rem+1.8vw),2.75rem)] leading-[1.08]">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

const SeeAll = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line-strong px-4 text-[15px] font-semibold transition-colors hover:border-accent hover:text-accent-text">
    {children} <ArrowRight aria-hidden className="size-4" />
  </Link>
)

function Rail({ items, loading }: { items: PublicItem[]; loading: boolean }) {
  if (loading) return <ItemGridSkeleton n={5} />
  return (
    <ul className="-mx-[var(--gutter)] flex snap-x snap-mandatory gap-4 overflow-x-auto px-[var(--gutter)] pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-x-4 sm:gap-y-8 sm:overflow-visible sm:px-0 lg:grid-cols-4 xl:grid-cols-5">
      {items.map((it, i) => (
        <li key={it.id} className="w-[44vw] max-w-[220px] shrink-0 snap-start sm:w-auto sm:max-w-none">
          <ItemCard item={it} priority={i < 2} />
        </li>
      ))}
    </ul>
  )
}

export default function Home() {
  const { whatsappUrl, follow } = useContact()
  const featured = useQuery('store:featured', () => store.catalog({ featured: true, limit: 10 }), { live: { topic: 'any' } })
  const latest = useQuery('store:latest', () => store.catalog({ kind: 'card', sort: 'featured', limit: 10 }), { live: { topic: 'any' } })
  const sealed = useQuery('store:sealed', () => store.catalog({ kind: 'sealed', limit: 5 }), { live: { topic: 'any' } })
  const facets = useQuery('store:facets', store.facets)
  useEffect(() => {
    document.title = 'Gimmy Cards · Cartas Pokémon TCG e produtos selados'
  }, [])
  const featuredCards = featured.data?.items ?? []
  const cards = (latest.data?.items ?? []).filter((i) => !featuredCards.some((f) => f.id === i.id)).slice(0, 10)

  return (
    <>
      <Hero featured={featuredCards} loading={featured.loading && !featured.data} counts={facets.data?.counts} />

      {(featured.loading || featuredCards.length > 0) && (
        <Section id="destaques" eyebrow="Escolhidas pela equipe" title="Em destaque" action={<SeeAll to="/catalogo">Ver todas as cartas</SeeAll>} className="pt-4 lg:pt-6">
          <Rail items={featuredCards} loading={featured.loading && !featured.data} />
        </Section>
      )}

      {latest.error ? (
        <div className="shell py-10"><ErrorState message="Não foi possível carregar o catálogo agora. Confira sua conexão." onRetry={latest.reload} /></div>
      ) : (
        (latest.loading || cards.length > 0) && (
          <Section id="cartas" eyebrow="Cartas avulsas" title="Disponíveis agora" action={<SeeAll to="/catalogo">Catálogo completo</SeeAll>}>
            <Rail items={cards} loading={latest.loading && !latest.data} />
          </Section>
        )
      )}

      {(sealed.loading || (sealed.data?.items.length ?? 0) > 0) && (
        <section aria-labelledby="selados" className="border-y border-line bg-bg-elevated">
          <div className="shell py-14 lg:py-20">
            <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
              <div className="max-w-2xl">
                <p className="t-eyebrow">Lacrados</p>
                <h2 id="selados" className="mt-2 text-[clamp(1.75rem,calc(1.2rem+1.8vw),2.75rem)] leading-[1.08]">Produtos selados</h2>
                <p className="mt-2 text-[16px] text-muted">Elite Trainer Box, booster box, blisters e boosters avulsos.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {SEALED_CATEGORIES.filter((c) => facets.data?.categories.includes(c.value)).map((c) => (
                  <Link key={c.value} to={`/selados?categoria=${c.value}`} className="rounded-full border border-line-strong px-3.5 py-2 text-[14px] font-medium hover:border-accent hover:text-accent-text">{c.label}</Link>
                ))}
              </div>
            </div>
            <Rail items={sealed.data?.items ?? []} loading={sealed.loading && !sealed.data} />
            <div className="mt-8"><SeeAll to="/selados">Ver todos os selados</SeeAll></div>
          </div>
        </section>
      )}

      {!latest.loading && !featured.loading && !sealed.loading && cards.length === 0 && featuredCards.length === 0 && (sealed.data?.items.length ?? 0) === 0 && (
        <div className="shell py-16 text-center">
          <Mascot pose="sleeping" width={180} className="mx-auto" />
          <p className="mt-4 text-[18px] font-semibold">O estoque está sendo atualizado.</p>
          <p className="mt-1 text-muted">Fale com a gente no WhatsApp para saber o que chegou.</p>
        </div>
      )}

      <Section id="sorteios-home" eyebrow="Comunidade" title="Sorteios por marco do grupo" action={<SeeAll to="/sorteios">Como funcionam</SeeAll>}>
        <RaffleGrid compact />
      </Section>

      <section id="como-comprar" aria-labelledby="comprar-title" className="shell scroll-mt-28 py-14 lg:py-20">
        <div className="grid gap-10 rounded-[32px] border border-line-strong bg-surface/80 p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:p-14">
          <div>
            <p className="t-eyebrow">Como comprar</p>
            <h2 id="comprar-title" className="mt-2 text-[clamp(1.75rem,calc(1.2rem+1.8vw),2.75rem)] leading-[1.08]">Sem cadastro, sem checkout. A conversa é com a gente.</h2>
            <ol className="mt-8 grid gap-5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {[
                ['1', 'Escolha', 'Adicione as cartas e produtos ao carrinho.'],
                ['2', 'Envie', 'O carrinho monta a mensagem com os itens e o total estimado.'],
                ['3', 'Combine', 'Confirmamos estoque, valor final, pagamento e entrega pelo WhatsApp.'],
              ].map(([n, t, d]) => (
                <li key={n} className="flex gap-3">
                  <span aria-hidden className="tabular grid size-9 shrink-0 place-items-center rounded-full bg-accent text-[15px] font-bold text-accent-ink">{n}</span>
                  <span><span className="block text-[16px] font-semibold">{t}</span><span className="block text-[14.5px] text-muted">{d}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-col items-center gap-5 text-center">
            <Mascot pose="waving" width={200} className="w-[160px] sm:w-[200px]" />
            <div className="flex flex-wrap justify-center gap-2">
              <a href={whatsappUrl} onClick={follow(waUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full bg-[#25d366] px-5 text-[15px] font-semibold text-[#073b1d] transition-transform active:scale-[.97]">
                <WhatsAppIcon className="size-5" /> Falar no WhatsApp <span className="sr-only">(abre em nova aba)</span>
              </a>
              <Link to="/carrinho" className="inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-5 text-[15px] font-semibold hover:border-accent">
                <ShoppingBag aria-hidden className="size-4" /> Ver carrinho
              </Link>
            </div>
            <p className="flex items-center gap-1.5 text-[13px] text-subtle"><MessageCircle aria-hidden className="size-3.5" /> Nada é cobrado pelo site. Valores e disponibilidade são confirmados na conversa.</p>
          </div>
        </div>
      </section>
      {facets.data && (facets.data.counts.card + facets.data.counts.sealed) > 0 && (
        <p className="shell -mt-6 text-center text-[13px] text-subtle">{fmt.format(facets.data.counts.card)} cartas e {fmt.format(facets.data.counts.sealed)} produtos selados anunciados agora.</p>
      )}
    </>
  )
}
