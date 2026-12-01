import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { cx } from '@/components/ui'
import { pct } from '@/lib/format'
import { change } from '@/lib/inventory'

/**
 * Change vs the previous period. Text stays in ink tokens; the arrow carries
 * direction and the tone says whether that direction is good (costs going
 * up is bad, so `invert`).
 */
export function Delta({ cur, prev, invert, className, short }: { cur: number; prev: number; invert?: boolean; className?: string; short?: boolean }) {
  const c = change(cur, prev)
  if (c === null)
    return <span className={cx('text-[12.5px] text-subtle', className)}>{cur === 0 ? 'sem movimento' : 'sem base anterior'}</span>
  const flat = Math.abs(c) < 0.005
  const good = flat ? null : invert ? c < 0 : c > 0
  const Icon = flat ? Minus : c > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cx('inline-flex items-center gap-1 text-[12.5px] font-medium', good === null ? 'text-subtle' : good ? 'text-success' : 'text-danger', className)}>
      <Icon aria-hidden className="size-3.5" />
      <span className="tabular">{flat ? '0%' : pct(Math.abs(c))}</span>
      <span className="font-normal text-subtle">{short ? 'vs. anterior' : 'vs. período anterior'}</span>
    </span>
  )
}

/** Label/value row used in summaries ("Receita bruta ... R$ 1.200,00"). */
export function Row({ label, value, strong, sub, tone, sign }: { label: ReactNode; value: ReactNode; strong?: boolean; sub?: ReactNode; tone?: 'danger' | 'success'; sign?: '+' | '−' | '=' }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-4 py-1.5', strong && 'border-t border-line pt-2.5 font-semibold')}>
      <dt className={cx('flex min-w-0 items-baseline gap-2', !strong && 'text-muted')}>
        {sign && <span aria-hidden className="tabular w-3 shrink-0 text-center text-subtle">{sign}</span>}
        <span className="min-w-0">
          {label}
          {sub && <span className="block text-[12px] font-normal text-subtle">{sub}</span>}
        </span>
      </dt>
      <dd className={cx('tabular shrink-0', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success')}>{value}</dd>
    </div>
  )
}

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12.5px] text-subtle">{label}</dt>
      <dd className="mt-0.5 text-[15px] font-medium">{children}</dd>
    </div>
  )
}
