import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarRange } from 'lucide-react'
import { cx } from '@/components/ui'
import { day } from '@/lib/format'
import { PERIODS, periodRange, todaySP, type PeriodKey } from '@/lib/inventory'

/** Period kept in the URL (?periodo=30d&de=…&ate=…) so a view can be shared or reloaded as is. */
export function usePeriod(fallback: PeriodKey = '30d') {
  const [params, setParams] = useSearchParams()
  const key = (PERIODS.some((p) => p.value === params.get('periodo')) ? params.get('periodo') : fallback) as PeriodKey
  const custom = { from: params.get('de') ?? '', to: params.get('ate') ?? '' }
  const range = useMemo(() => periodRange(key, custom), [key, custom.from, custom.to]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: PeriodKey, c?: { from: string; to: string }) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        n.set('periodo', k)
        if (k === 'custom') {
          const r = periodRange('custom', c ?? range)
          n.set('de', r.from)
          n.set('ate', r.to)
        } else {
          n.delete('de')
          n.delete('ate')
        }
        return n
      },
      { replace: true },
    )
  return { key, range, set }
}

export function PeriodFilter({ period, className }: { period: ReturnType<typeof usePeriod>; className?: string }) {
  const { key, range, set } = period
  const max = todaySP()
  return (
    <div className={cx('flex min-w-0 max-w-full flex-wrap items-center gap-2', className)}>
      <div role="radiogroup" aria-label="Período" className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-[14px] border border-line bg-surface-2/40 p-[3px] [scrollbar-width:none]">
        {PERIODS.map((p) => {
          const on = key === p.value
          return (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => set(p.value)}
              className={cx('relative h-9 shrink-0 rounded-[11px] px-3 text-[14px] font-medium transition-colors', on ? 'border border-line-strong bg-surface text-ink shadow-[0_6px_14px_-8px_rgb(0_0_0/.5)]' : 'text-muted hover:text-ink')}
            >
              {p.label}
            </button>
          )
        })}
      </div>
      {key === 'custom' ? (
        <div className="flex items-center gap-1.5 text-[14px]">
          <label className="sr-only" htmlFor="periodo-de">Data inicial</label>
          <input id="periodo-de" type="date" max={max} value={range.from} onChange={(e) => e.target.value && set('custom', { from: e.target.value, to: range.to })} className="h-9 rounded-[10px] border border-line-strong bg-surface px-2 text-[14px]" />
          <span aria-hidden className="text-subtle">até</span>
          <label className="sr-only" htmlFor="periodo-ate">Data final</label>
          <input id="periodo-ate" type="date" max={max} value={range.to} onChange={(e) => e.target.value && set('custom', { from: range.from, to: e.target.value })} className="h-9 rounded-[10px] border border-line-strong bg-surface px-2 text-[14px]" />
        </div>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-[13px] text-subtle">
          <CalendarRange aria-hidden className="size-3.5" />
          {range.from === range.to ? day(range.from) : `${day(range.from)} a ${day(range.to)}`}
        </p>
      )}
    </div>
  )
}
