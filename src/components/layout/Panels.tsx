import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cx } from '@/components/ui'

export function PageTitle({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-[clamp(1.75rem,calc(1.3rem_+_1.2vw),2.35rem)] leading-tight font-bold tracking-[-0.015em]">{title}</h1>
        {children && <div className="mt-1.5 text-[15px] text-muted">{children}</div>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </header>
  )
}

/** Admin surface. Solid (no backdrop blur): dozens of these render at once. */
export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-[22px] border border-line bg-surface/85 p-5 shadow-soft sm:p-6', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[17px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function FilterTabs<T extends string>({ value, onChange, options }: { value: T; onChange(v: NoInfer<T>): void; options: { value: NoInfer<T>; label: string; count?: number }[] }) {
  return (
    <div className="-mx-1 mb-5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      <div role="tablist" className="inline-flex gap-0.5 rounded-[14px] border border-line bg-surface-2/40 p-[3px]">
        {options.map((o) => {
          const on = value === o.value
          return (
            <button
              key={o.value}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => onChange(o.value)}
              className={cx('relative flex h-9 shrink-0 items-center gap-2 rounded-[11px] px-3.5 text-[14px] font-medium transition-colors', on ? 'text-ink' : 'text-muted hover:text-ink')}
            >
              {on && <span aria-hidden className="absolute inset-0 rounded-[11px] border border-line-strong bg-surface shadow-[0_6px_14px_-8px_rgb(0_0_0/.5)]" />}
              <span className="relative">{o.label}</span>
              {o.count !== undefined && (
                <span className={cx('tabular relative rounded-full px-1.5 text-[12px]', on ? 'bg-accent-soft text-accent-text' : 'bg-surface-3/60')}>{o.count}</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Client-side pagination for admin tables. */
export function usePaged<T>(items: T[], size = 25) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(items.length / size))
  useEffect(() => {
    if (page > pages - 1) setPage(0)
  }, [pages, page])
  const slice = useMemo(() => items.slice(page * size, page * size + size), [items, page, size])
  return { slice, page, pages, setPage, total: items.length, from: items.length ? page * size + 1 : 0, to: Math.min(items.length, page * size + size) }
}

export function Pager({ page, pages, setPage, from, to, total }: { page: number; pages: number; setPage(p: number): void; from: number; to: number; total: number }) {
  if (total === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-subtle">
      <span className="tabular">
        {from}–{to} de {total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Página anterior" className="grid size-8 place-items-center rounded-lg border border-line-strong disabled:opacity-35 hover:border-accent">
          <ChevronLeft className="size-4" />
        </button>
        <span className="tabular px-2">{page + 1} / {pages}</span>
        <button type="button" onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Próxima página" className="grid size-8 place-items-center rounded-lg border border-line-strong disabled:opacity-35 hover:border-accent">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
