/** Units the Gimmy Cards hands over in a trade (cards and sealed products). Shared by the trade form and the quick entry. */
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { CardImage, ConditionTag } from '@/components/cards/CardVisuals'
import { cx, Skeleton } from '@/components/ui'
import { catalogImage, money, refOf, sealedLabel } from '@/lib/format'
import type { Unit } from '@/lib/types'

export function GivenPicker({ units, loading, value, onChange, maxHeight = 'max-h-80', id = 'busca-troca' }: { units: Unit[]; loading: boolean; value: string[]; onChange(ids: string[]): void; maxHeight?: string; id?: string }) {
  const [search, setSearch] = useState('')
  const term = search.trim().toLowerCase()
  const visible = useMemo(() => units.filter((u) => !term || [u.card!.name, u.card!.pokemon, u.card!.collection, refOf('unit', u.ref)].some((s) => s.toLowerCase().includes(term))), [units, term])
  const chosen = units.filter((u) => value.includes(u.id))
  // units of the same model still in stock (available only; reserved ones are held for a customer)
  const inStock = useMemo(() => units.reduce((m, u) => (u.status === 'available' ? m.set(u.card_id, (m.get(u.card_id) ?? 0) + 1) : m), new Map<string, number>()), [units])
  return (
    <>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
        <label htmlFor={id} className="sr-only">Buscar no estoque</label>
        <input id={id} type="search" enterKeyHint="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar no estoque" className="h-11 w-full rounded-2xl border border-line-strong bg-surface pr-4 pl-10 text-[15px] placeholder:text-subtle focus:border-accent focus:outline-none" />
      </div>
      <p id={`${id}-held`} className="sr-only">Unidade reservada para um cliente. Libere a reserva no estoque antes de usá-la numa troca.</p>
      {loading ? (
        <Skeleton className="mt-3 h-48" />
      ) : (
        <ul className={cx('mt-3 overflow-y-auto rounded-2xl border border-line', maxHeight)}>
          {[...chosen.filter((u) => !visible.includes(u)), ...visible].slice(0, 80).map((u) => {
            const on = value.includes(u.id)
            const held = u.status !== 'available' && !on
            const n = inStock.get(u.card_id) ?? 0
            return (
              <li key={u.id} className="border-t border-line first:border-t-0">
                <label className={cx('flex min-h-12 items-center gap-3 px-3 py-2', held ? 'cursor-not-allowed opacity-55' : 'cursor-pointer', on ? 'bg-accent-soft' : !held && 'hover:bg-surface-2')}>
                  <input type="checkbox" checked={on} disabled={held} aria-describedby={held ? `${id}-held` : undefined} onChange={() => onChange(on ? value.filter((x) => x !== u.id) : [...value, u.id])} className="size-5 shrink-0 accent-[var(--accent)]" />
                  <CardImage path={catalogImage(u.card)} alt="" fit={u.card!.kind === 'sealed' ? 'contain' : 'cover'} className="h-11 w-8 shrink-0 rounded" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{u.card!.name}</span>
                    <span className="block truncate text-[12px] text-subtle">{refOf('unit', u.ref)} · {u.card!.kind === 'sealed' ? sealedLabel(u.card!.sealed_category) : u.card!.collection}{n > 1 && ` · ${n} no estoque`}<span className="sm:hidden"> · custo {money(u.cost)}</span></span>
                    {held && <span className="block text-[12px] font-semibold text-warning">Reservada: libere no estoque antes de trocar</span>}
                  </span>
                  <ConditionTag value={u.condition} />
                  <span className="tabular hidden w-24 text-right text-[13.5px] font-medium sm:block">custo {money(u.cost)}</span>
                </label>
              </li>
            )
          })}
          {visible.length === 0 && <li className="px-3 py-4 text-center text-[14px] text-muted">Nada no estoque com “{search.trim()}”.</li>}
        </ul>
      )}
    </>
  )
}
