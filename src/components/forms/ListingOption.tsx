/**
 * "Anunciar também no marketplace" (V9.2): registering and listing in the same
 * operation. The server creates or updates the listing of the item + condition
 * in the same transaction as the stock entry. The price is never derived from
 * the cost and nothing is published without a valid price.
 */
import { useId } from 'react'
import { Store } from 'lucide-react'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { money } from '@/lib/format'
import type { CardCondition } from '@/lib/types'
import { cx } from '@/components/ui'
import { MoneyInput, moneyOf } from './OpForms'

export interface ListingDraft {
  publish: boolean
  price: string
}
export const emptyListing = (publish = true): ListingDraft => ({ publish, price: '' })

/** Payload for the server (undefined when not listing). */
export const listingPayload = (d: ListingDraft) => (d.publish ? { publish: true, price: moneyOf(d.price || '') } : undefined)

/** Error message, or null when the draft can be sent. */
export function listingError(d: ListingDraft, name?: string) {
  if (!d.publish) return null
  const v = moneyOf(d.price || '')
  if (!Number.isFinite(v) || v <= 0) return `Informe o preço de anúncio${name ? ` de ${name}` : ''} ou desmarque “Anunciar também”.`
  return null
}

/** tcgdex: official image · own: catalog image sent now · private: only internal unit photos · none */
export type ImageSource = 'tcgdex' | 'own' | 'private' | 'none'

const IMAGE_TEXT: Record<ImageSource, string> = {
  tcgdex: 'Imagem na vitrine: a oficial da TCGdex.',
  own: 'Imagem na vitrine: a enviada neste cadastro.',
  private: 'As fotos deste cadastro ficam internas; sem imagem de catálogo, a vitrine mostra o mascote.',
  none: 'Sem imagem: a vitrine mostra o mascote até vocês enviarem uma.',
}

export function ListingOption({
  value, onChange, units, cardId, conditions, image, compact, invalid, label = 'Anunciar também no marketplace',
}: {
  value: ListingDraft
  onChange(v: ListingDraft): void
  /** units entering now */
  units: number
  /** registered item, to show its current listing */
  cardId?: string
  /** conditions entering now (cards); empty for sealed products */
  conditions?: CardCondition[]
  image: ImageSource
  compact?: boolean
  invalid?: boolean
  label?: string
}) {
  const id = useId()
  const listings = useQuery(`listings:${cardId ?? ''}`, () => (cardId ? api.listings({ card_id: cardId }) : Promise.resolve([])), { enabled: !!cardId && value.publish })
  const conds = [...new Set(conditions ?? [])]
  const current = (listings.data ?? []).filter((l) => (conds.length ? l.condition !== null && conds.includes(l.condition) : l.condition === null))
  const set = (p: Partial<ListingDraft>) => onChange({ ...value, ...p })

  return (
    <div className={cx('rounded-2xl border transition-colors', value.publish ? 'border-accent/45 bg-accent-soft/40' : 'border-line-strong', compact ? 'p-3' : 'p-4')}>
      <label htmlFor={`${id}-on`} className="flex cursor-pointer items-start gap-3">
        <input id={`${id}-on`} type="checkbox" checked={value.publish} onChange={(e) => set({ publish: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-[14.5px] font-semibold"><Store aria-hidden className="size-4 text-accent-text" /> {label}</span>
          {!value.publish && <span className="block text-[12.5px] text-subtle">O item entra só no estoque. Dá para anunciar depois, em Anúncios.</span>}
        </span>
      </label>
      {value.publish && (
        <div className={cx('mt-3 grid gap-3', !compact && 'sm:grid-cols-[minmax(0,13rem)_1fr] sm:items-start')}>
          <div>
            <label htmlFor={`${id}-price`} className="mb-1.5 block text-[13.5px] font-medium">Preço público (cada)</label>
            <MoneyInput id={`${id}-price`} value={value.price} onChange={(v) => set({ price: v })} invalid={invalid} aria-describedby={`${id}-info`} />
          </div>
          <ul id={`${id}-info`} className="space-y-1 text-[12.5px] leading-snug text-muted sm:pt-1">
            <li>
              <b className="tabular font-semibold text-ink">{units} {units === 1 ? 'unidade entra' : 'unidades entram'}</b> à venda{conds.length > 1 ? `, um anúncio por condição (${conds.join(', ')})` : ''}. O custo não aparece para visitantes.
            </li>
            {current.map((l) => (
              <li key={l.id}>
                Já anunciada{l.condition ? ` em ${l.condition}` : ''} por <b className="tabular">{money(l.price)}</b> com {l.available} em estoque: o anúncio é atualizado, não duplicado.
              </li>
            ))}
            <li>{IMAGE_TEXT[image]} Fotos reais da unidade podem ser mostradas pela página Anúncios.</li>
          </ul>
        </div>
      )}
    </div>
  )
}
