import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '@/components/ui'
import { dayShort, money } from '@/lib/format'

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const axisMoney = (v: number) => (v === 0 ? 'R$ 0' : `${v < 0 ? '−' : ''}R$ ${Math.abs(v) >= 1000 ? compact.format(Math.abs(v)) : Math.round(Math.abs(v))}`)
export const monthLabel = (d: string, long = false) =>
  new Intl.DateTimeFormat('pt-BR', long ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' })
    .format(new Date(d.slice(0, 10) + 'T12:00:00Z'))
    .replace('.', '')

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(320)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** "Nice" scale over [min, max] (min ≤ 0), about 4 steps. */
function scale(min: number, max: number) {
  const span = Math.max(max - min, 1)
  const raw = span / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  const lo = Math.floor(min / step) * step
  const hi = Math.max(step, Math.ceil(max / step) * step)
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100)
  return { lo, hi, ticks }
}

/** Legend item: identity is never colour alone (the label is always next to it). */
export function Key({ swatch, children }: { swatch: 'series-1' | 'series-2' | 'line' | 'danger'; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      {swatch === 'line' ? (
        <span aria-hidden className="h-[3px] w-4 rounded-full bg-ink" />
      ) : (
        <span aria-hidden className={cx('size-2.5 rounded-[3px]', swatch === 'series-1' ? 'bg-series-1' : swatch === 'series-2' ? 'bg-series-2' : 'bg-danger')} />
      )}
      {children}
    </span>
  )
}

function TableToggle({ table, onToggle }: { table: boolean; onToggle(): void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={table} className="ml-auto rounded-lg px-2 py-1 text-[13px] font-medium text-accent-text hover:bg-accent-soft">
      {table ? 'Ver gráfico' : 'Ver tabela'}
    </button>
  )
}

const barPath = (x: number, y0: number, y1: number, w: number) => {
  // rounded end away from the baseline, square at the baseline
  const h = Math.abs(y1 - y0)
  if (h < 1) return ''
  const r = Math.min(3, h, w / 2)
  return y1 < y0
    ? `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`
    : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`
}

export interface FinancePoint {
  date: string
  revenue: number
  disbursements: number
  profit: number
  in_range: boolean
}

/**
 * Chart 01 — revenue and disbursements as bars, realised profit as a line,
 * all on ONE money axis (profit may go below zero). Hover shows the values;
 * a table view is always available.
 */
export function FinanceChart({ data, bucket }: { data: FinancePoint[]; bucket: 'day' | 'month' }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const H = 248
  const pad = { t: 12, r: 8, b: 26, l: 60 }
  const plotW = width - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const max = Math.max(0, ...data.map((d) => Math.max(d.revenue, d.disbursements, d.profit)))
  const min = Math.min(0, ...data.map((d) => d.profit))
  const { lo, hi, ticks } = scale(min, max)
  const n = Math.max(1, data.length)
  const band = plotW / n
  const barW = Math.max(2, Math.min(12, (band - 6) / 2))
  const y = (v: number) => pad.t + plotH - ((v - lo) / (hi - lo)) * plotH
  const cx0 = (i: number) => pad.l + i * band + band / 2
  const label = (d: string) => (bucket === 'month' ? monthLabel(d) : dayShort(d))
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(plotW / 56))))
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${cx0(i)},${y(d.profit)}`).join(' ')
  const h = hover !== null ? data[hover] : null

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted">
        <Key swatch="series-1">Receita de vendas</Key>
        <Key swatch="series-2">Desembolsos</Key>
        <Key swatch="line">Lucro realizado</Key>
        <TableToggle table={table} onToggle={() => setTable((t) => !t)} />
      </div>
      {table ? (
        <div className="max-h-[260px] overflow-auto rounded-xl border border-line">
          <table className="w-full text-[13.5px]">
            <caption className="sr-only">Receita, desembolsos e lucro por {bucket === 'month' ? 'mês' : 'dia'}</caption>
            <thead className="sticky top-0 bg-surface text-left text-subtle">
              <tr><th className="px-3 py-2 font-medium">{bucket === 'month' ? 'Mês' : 'Dia'}</th><th className="px-3 py-2 text-right font-medium">Receita</th><th className="px-3 py-2 text-right font-medium">Desembolsos</th><th className="px-3 py-2 text-right font-medium">Lucro</th></tr>
            </thead>
            <tbody className="tabular">
              {data.filter((d) => d.in_range).map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="px-3 py-1.5">{label(d.date)}</td>
                  <td className="px-3 py-1.5 text-right">{money(d.revenue)}</td>
                  <td className="px-3 py-1.5 text-right">{money(d.disbursements)}</td>
                  <td className={cx('px-3 py-1.5 text-right font-medium', d.profit < 0 && 'text-danger')}>{money(d.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative min-w-0" onMouseLeave={() => setHover(null)}>
          <svg width={width} height={H} role="img" aria-label="Gráfico de receita, desembolsos e lucro. Use “Ver tabela” para os valores." className="block">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-line-strong' : 'stroke-line'} strokeDasharray={t === 0 ? undefined : '2 4'} />
                <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-subtle text-[11px] tabular">{axisMoney(t)}</text>
              </g>
            ))}
            {data.map((d, i) => (
              <g key={d.date} opacity={d.in_range ? 1 : 0.35}>
                {hover === i && <rect x={pad.l + i * band} y={pad.t} width={band} height={plotH} rx={6} className="fill-ink/[.05]" />}
                <path d={barPath(cx0(i) - barW - 1, y(0), y(d.revenue), barW)} className="fill-series-1" />
                <path d={barPath(cx0(i) + 1, y(0), y(d.disbursements), barW)} className="fill-series-2" />
                {(i % every === 0 || i === n - 1) && <text x={cx0(i)} y={H - 8} textAnchor="middle" className="fill-subtle text-[11px] tabular">{label(d.date)}</text>}
              </g>
            ))}
            <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-ink" />
            {h && hover !== null && <circle cx={cx0(hover)} cy={y(h.profit)} r={4.5} strokeWidth={2} className="fill-ink stroke-surface" />}
            {data.map((d, i) => (
              <rect key={d.date} x={pad.l + i * band} y={pad.t} width={band} height={plotH + 14} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
            ))}
          </svg>
          {h && hover !== null && (
            <div role="status" className="pointer-events-none absolute top-1 z-10 w-[12rem] rounded-xl border border-line-strong bg-bg-elevated p-3 text-[13px] shadow-pop" style={{ left: Math.min(Math.max(cx0(hover) - 96, 0), width - 194) }}>
              <p className="font-semibold">{bucket === 'month' ? monthLabel(h.date, true) : dayShort(h.date)}{!h.in_range && <span className="font-normal text-subtle"> · fora do período</span>}</p>
              <dl className="tabular mt-1.5 space-y-0.5">
                <div className="flex justify-between gap-3"><dt className="text-muted">Receita</dt><dd>{money(h.revenue)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">Desembolsos</dt><dd>{money(h.disbursements)}</dd></div>
                <div className="flex justify-between gap-3 border-t border-line pt-1 font-semibold"><dt>Lucro</dt><dd className={h.profit < 0 ? 'text-danger' : undefined}>{money(h.profit)}</dd></div>
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Chart 03 — realised profit per month; losses are drawn below zero, in the danger tone and with a minus sign. */
export function MonthlyProfitChart({ data }: { data: { month: string; profit: number; in_range: boolean }[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const H = 210
  const pad = { t: 10, r: 6, b: 24, l: 56 }
  const plotW = width - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const { lo, hi, ticks } = scale(Math.min(0, ...data.map((d) => d.profit)), Math.max(0, ...data.map((d) => d.profit)))
  const n = Math.max(1, data.length)
  const band = plotW / n
  const barW = Math.max(6, Math.min(28, band - 10))
  const y = (v: number) => pad.t + plotH - ((v - lo) / (hi - lo)) * plotH
  const h = hover !== null ? data[hover] : null
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted">
        <Key swatch="series-1">Lucro</Key>
        <Key swatch="danger">Prejuízo</Key>
        <TableToggle table={table} onToggle={() => setTable((t) => !t)} />
      </div>
      {table ? (
        <table className="w-full text-[13.5px]">
          <caption className="sr-only">Lucro realizado por mês</caption>
          <tbody className="tabular">
            {data.map((d) => (
              <tr key={d.month} className="border-t border-line first:border-t-0">
                <td className="py-1.5 capitalize">{monthLabel(d.month, true)}</td>
                <td className={cx('py-1.5 text-right font-medium', d.profit < 0 && 'text-danger')}>{money(d.profit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={ref} className="relative min-w-0" onMouseLeave={() => setHover(null)}>
          <svg width={width} height={H} role="img" aria-label="Lucro realizado por mês. Use “Ver tabela” para os valores." className="block">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-line-strong' : 'stroke-line'} strokeDasharray={t === 0 ? undefined : '2 4'} />
                <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-subtle text-[11px] tabular">{axisMoney(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = pad.l + i * band + (band - barW) / 2
              return (
                <g key={d.month} opacity={d.in_range ? 1 : 0.45} onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}>
                  <rect x={pad.l + i * band} y={pad.t} width={band} height={plotH + 14} fill="transparent" />
                  <path d={barPath(x, y(0), y(d.profit), barW)} className={d.profit < 0 ? 'fill-danger' : 'fill-series-1'} />
                  {(n <= 8 || i % 2 === n % 2 || i === n - 1) && <text x={x + barW / 2} y={H - 7} textAnchor="middle" className="fill-subtle text-[11px] capitalize">{monthLabel(d.month)}</text>}
                </g>
              )
            })}
          </svg>
          {h && hover !== null && (
            <div role="status" className="pointer-events-none absolute top-1 z-10 rounded-xl border border-line-strong bg-bg-elevated px-3 py-2 text-[13px] shadow-pop" style={{ left: Math.min(Math.max(pad.l + hover * band + band / 2 - 80, 0), width - 170) }}>
              <p className="font-semibold capitalize">{monthLabel(h.month, true)}</p>
              <p className={cx('tabular', h.profit < 0 ? 'text-danger' : 'text-ink')}>{h.profit < 0 ? 'Prejuízo de ' : 'Lucro de '}{money(Math.abs(h.profit))}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Single-series horizontal bars (magnitude) with value and share. */
export function BarList({ items, format = money, label, total }: { items: { label: string; value: number; hint?: string; note?: string }[]; format?: (v: number) => string; label: string; total?: number }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  const sum = total ?? items.reduce((a, b) => a + b.value, 0)
  return (
    <ul aria-label={label} className="space-y-3.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="min-w-0 truncate font-medium">{i.label}{i.note && <span className="block text-[12px] font-normal text-subtle">{i.note}</span>}</span>
            <span className="tabular shrink-0 text-right">
              {format(i.value)}
              <span className="ml-1.5 text-subtle">{i.hint ?? (sum > 0 ? `${Math.round((i.value / sum) * 100)}%` : '0%')}</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-2">
            <div className="h-2 rounded-full bg-series-1" style={{ width: `${i.value > 0 ? Math.max(2, (i.value / max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
