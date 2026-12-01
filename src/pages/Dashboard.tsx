import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Camera, Clock, Info, PackageOpen, ShoppingBag, TrendingDown } from 'lucide-react'
import { useAuth } from '@/app/providers'
import { CardImage } from '@/components/cards/CardVisuals'
import { BarList, FinanceChart, MonthlyProfitChart } from '@/components/charts/Charts'
import { Delta, Row } from '@/components/layout/Bits'
import { Panel } from '@/components/layout/Panels'
import { PeriodFilter, usePeriod } from '@/components/layout/PeriodFilter'
import { ButtonLink, cx, ErrorState, Skeleton, Tooltip } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { CARD_PURCHASES_LABEL, dateTime, day, dayShort, EXPENSE_CATEGORIES, expenseLabel, int, money, refOf, relative, timeOnly } from '@/lib/format'
import { ACTION_LABEL, auditHref, describeAudit } from '@/lib/labels'
import type { Dashboard as Data } from '@/lib/types'

const greet = () => {
  const h = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }).format(new Date()))
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
const plural = (n: number, one: string, many: string) => `${int(n)} ${n === 1 ? one : many}`

/** Short explanation next to a label, available on hover and keyboard focus. */
function Hint({ text }: { text: string }) {
  return (
    <Tooltip label={text}>
      <button type="button" aria-label={text} className="grid size-5 place-items-center rounded-full text-subtle hover:text-ink">
        <Info aria-hidden className="size-3.5" />
      </button>
    </Tooltip>
  )
}

export default function Dashboard() {
  const { profile } = useAuth()
  const period = usePeriod('30d')
  const { from, to } = period.range
  const q = useQuery(`dash:${from}:${to}`, () => api.dashboard(from, to), { live: { topic: 'any' }, poll: 60_000 })
  const d = q.data
  const c = d?.current

  return (
    <>
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[15px] text-muted">{greet()}, {profile?.full_name.split(' ')[0]}</p>
          <h1 className="text-[clamp(1.9rem,calc(1.4rem+1.3vw),2.5rem)] leading-tight font-bold tracking-[-0.015em]">Visão geral</h1>
          <p className="mt-1 text-[15px] text-muted">Vendas, gastos, lucro e estoque da Gimmy Cards no período escolhido.</p>
        </div>
        <ButtonLink to="/vendas/nova" icon={<ShoppingBag className="size-4" />}>Registrar venda</ButtonLink>
      </header>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <PeriodFilter period={period} />
        {d && <p className="text-[13px] text-subtle">Atualizado às {timeOnly(d.generated_at)}</p>}
      </div>
      {q.error && <ErrorState message={q.error} onRetry={q.reload} />}

      {c && (
        <ul aria-label="Resumo do período" className="mb-5 flex flex-wrap gap-2 text-[14px]">
          {[
            plural(c.units_sold, 'carta vendida', 'cartas vendidas'),
            `${money(c.exp_envio)} gastos com envios`,
            plural(c.units_acquired, 'carta adicionada ao estoque', 'cartas adicionadas ao estoque'),
            plural(c.trades, 'troca', 'trocas'),
          ].map((t) => (
            <li key={t} className="tabular rounded-full border border-line bg-surface/70 px-3 py-1.5">{t}</li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <ProfitPanel d={d} className="lg:col-span-5" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
          <Primary label="Receita de vendas" hint="Soma do valor das vendas registradas no período." value={c && money(c.revenue)} foot={d && <Delta cur={d.current.revenue} prev={d.previous.revenue} short />} />
          <Primary label="Desembolsos" hint="Total de dinheiro gasto no período: compra de cartas, produtos, envios e outros." value={c && money(c.disbursements)} foot={d && <Delta cur={d.current.disbursements} prev={d.previous.disbursements} invert short />} />
          <Primary label="Investimento em estoque" hint="Valor de aquisição das cartas disponíveis e reservadas. É o saldo de agora, não depende do período." value={d && money(d.stock.investment)} badge="agora" foot={d && <span className="text-[12.5px] text-subtle">{plural(d.stock.cards, 'carta diferente', 'cartas diferentes')}</span>} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-[20px] border border-line bg-surface/85 p-4 sm:col-span-3 sm:grid-cols-3 sm:p-5">
            <Secondary label="Cartas disponíveis" badge="agora" value={d && int(d.stock.available)} sub={d && d.stock.reserved ? `+ ${d.stock.reserved} reservada${d.stock.reserved > 1 ? 's' : ''}` : undefined} />
            <Secondary label="Cartas vendidas" value={c && int(c.units_sold)} sub={d && <Delta cur={d.current.units_sold} prev={d.previous.units_sold} short />} />
            <Secondary label="Unidades adquiridas" value={c && int(c.units_acquired)} sub="compras, trocas e entradas" />
            <Secondary label="Trocas realizadas" value={c && int(c.trades)} />
            <Secondary label="Despesas operacionais" hint="Envios, produtos e outros. Não inclui a compra de cartas." value={c && money(c.expenses)} sub={d && <Delta cur={d.current.expenses} prev={d.previous.expenses} invert short />} />
            <Secondary label="Lucro no período anterior" value={d && money(d.previous.profit)} sub={d && `${day(d.prev_from)} a ${day(d.prev_to)}`} />
          </dl>
        </div>

        <Panel title="Evolução financeira" action={<span className="text-[12.5px] text-subtle">{d?.bucket === 'month' ? 'por mês' : 'por dia'}</span>} className="lg:col-span-8">
          {d ? <FinanceChart data={d.series} bucket={d.bucket} /> : <Skeleton className="h-64" />}
        </Panel>
        <SpendPanel d={d} className="lg:col-span-4" />

        <Panel title="Lucro mensal" action={<span className="text-[12.5px] text-subtle">últimos 12 meses</span>} className="lg:col-span-7">
          {d ? <MonthlyProfitChart data={d.monthly} /> : <Skeleton className="h-52" />}
          <p className="mt-3 text-[12.5px] text-subtle">Comprar cartas não aparece como prejuízo: o custo entra quando a carta é vendida.</p>
        </Panel>
        <StockFlow d={d} className="lg:col-span-5" />

        <RecentSales d={d} className="lg:col-span-7" />
        <TopCards d={d} className="lg:col-span-5" />

        <RecentExpenses d={d} className="lg:col-span-4" />
        <RecentMoves d={d} className="lg:col-span-4" />
        <Alerts d={d} className="lg:col-span-4" />

        <Team d={d} className="lg:col-span-5" />
        <Activity d={d} className="lg:col-span-7" />
      </div>
    </>
  )
}

function Primary({ label, hint, value, foot, badge }: { label: string; hint: string; value?: string | false | null; foot?: ReactNode; badge?: string }) {
  return (
    <div className="flex min-h-[124px] flex-col rounded-[20px] border border-line bg-surface/85 p-4 shadow-soft">
      <p className="flex items-center gap-1 text-[13.5px] text-muted">
        {label}
        <Hint text={hint} />
        {badge && <span className="ml-auto rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-subtle">{badge}</span>}
      </p>
      {value ? <p className="tabular mt-auto pt-2 text-[clamp(1.25rem,calc(0.95rem+0.8vw),1.7rem)] leading-tight font-bold">{value}</p> : <Skeleton className="mt-auto h-7 w-28" />}
      <div className="mt-1 min-h-[18px]">{foot}</div>
    </div>
  )
}

function Secondary({ label, value, sub, hint, badge }: { label: string; value?: string | false | null; sub?: ReactNode; hint?: string; badge?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1 text-[12.5px] text-muted">
        <span className="truncate">{label}</span>
        {hint && <Hint text={hint} />}
        {badge && <span className="rounded-full bg-surface-2 px-1.5 text-[10.5px] font-semibold text-subtle">{badge}</span>}
      </dt>
      <dd className="tabular mt-0.5 text-[1.15rem] font-bold">{value || <Skeleton className="h-6 w-16" />}</dd>
      {sub && <dd className="text-[12px] text-subtle">{sub}</dd>}
    </div>
  )
}

/** The headline: realised profit and exactly how it is built. */
function ProfitPanel({ d, className }: { d?: Data; className?: string }) {
  const c = d?.current
  return (
    <section className={cx('relative overflow-hidden rounded-[24px] border border-line-strong bg-bg-elevated p-5 shadow-pop sm:p-6', className)} aria-labelledby="lucro-titulo">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-20 size-64 rounded-full bg-[radial-gradient(closest-side,rgb(64_217_208/.16),transparent)]" />
      <p className="flex items-center gap-1">
        <span id="lucro-titulo" className="t-eyebrow">Lucro realizado</span>
        <Hint text="Resultado das vendas depois do custo das cartas vendidas e das despesas do período." />
      </p>
      {c ? (
        <>
          <p className={cx('tabular mt-2 text-[clamp(2.2rem,calc(1.6rem+2vw),3.1rem)] leading-none font-bold tracking-[-0.02em]', c.profit < 0 && 'text-danger')}>{money(c.profit)}</p>
          <Delta cur={c.profit} prev={d!.previous.profit} className="mt-2" />
          <dl className="mt-5 text-[14px]">
            <Row label="Receita das vendas" value={money(c.revenue)} sub={`${plural(c.sales, 'venda', 'vendas')} · ${plural(c.units_sold, 'carta', 'cartas')}`} />
            <Row sign="−" label="Custo das cartas vendidas" value={money(c.cogs)} sub="o que foi pago por elas" />
            <Row sign="−" label="Despesas do período" value={money(c.expenses)} sub="envios, produtos e outros" />
            {c.writeoffs !== 0 && <Row sign="−" label="Baixas (perdas)" value={money(c.writeoffs)} />}
            {c.trade_gain !== 0 && <Row sign="+" label="Dinheiro recebido em trocas acima do custo" value={money(c.trade_gain)} />}
            <Row strong label="Lucro realizado" value={money(c.profit)} tone={c.profit < 0 ? 'danger' : undefined} />
          </dl>
        </>
      ) : (
        <div className="mt-3 space-y-3"><Skeleton className="h-12 w-48" /><Skeleton className="h-40" /></div>
      )}
    </section>
  )
}

/** Chart 02 — where the money went in the period. */
function SpendPanel({ d, className }: { d?: Data; className?: string }) {
  const c = d?.current
  return (
    <Panel title="Gastos por categoria" className={className}>
      {!c ? (
        <Skeleton className="h-56" />
      ) : (
        <>
          <p className="tabular mb-4 text-[1.5rem] font-bold">{money(c.disbursements)}</p>
          {c.disbursements === 0 ? (
            <p className="text-[14px] text-muted">Nenhum gasto no período.</p>
          ) : (
            <BarList
              label="Gastos por categoria"
              items={[
                { label: CARD_PURCHASES_LABEL, value: c.card_purchases, note: 'vira estoque' },
                ...EXPENSE_CATEGORIES.map((x) => ({ label: x.label, value: c[`exp_${x.value}`] })),
              ]}
            />
          )}
          <p className="mt-4 text-[12.5px] text-subtle">Compra de cartas vira investimento em estoque. As outras categorias entram no lucro.</p>
        </>
      )}
    </Panel>
  )
}

/** Chart 04 — units in and out of the stock in the period. */
function StockFlow({ d, className }: { d?: Data; className?: string }) {
  const f = d?.stock_flow
  const ins: [string, number][] = f ? [['Compras', f.in_purchase], ['Trocas', f.in_trade], ['Estoque existente', f.in_other]] : []
  const outs: [string, number][] = f ? [['Vendas', f.out_sale], ['Trocas', f.out_trade], ['Baixas', f.out_writeoff]] : []
  const max = Math.max(1, ...[...ins, ...outs].map(([, v]) => v))
  const col = (title: string, Icon: typeof ArrowDownLeft, rows: [string, number][], tone: string) => (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold">
        <Icon aria-hidden className="size-4" />
        {title}
        <span className="tabular ml-auto font-normal text-subtle">{rows.reduce((a, [, v]) => a + v, 0)} un.</span>
      </p>
      <ul className="space-y-2.5">
        {rows.map(([l, v]) => (
          <li key={l}>
            <div className="mb-1 flex justify-between text-[13px]"><span className="text-muted">{l}</span><span className="tabular font-medium">{v}</span></div>
            <div className="h-2 rounded-full bg-surface-2"><div className={cx('h-2 rounded-full', tone)} style={{ width: `${v > 0 ? Math.max(3, (v / max) * 100) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </div>
  )
  return (
    <Panel title="Movimentação do estoque" action={<span className="text-[12.5px] text-subtle">unidades no período</span>} className={className}>
      {!f ? <Skeleton className="h-48" /> : <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">{col('Entradas', ArrowDownLeft, ins, 'bg-series-1')}{col('Saídas', ArrowUpRight, outs, 'bg-series-2')}</div>}
    </Panel>
  )
}

function RecentSales({ d, className }: { d?: Data; className?: string }) {
  return (
    <Panel title="Vendas recentes" action={<Link to="/vendas" className="text-[13px] font-semibold text-accent-text hover:underline">Todas as vendas</Link>} className={className}>
      {!d ? <Skeleton className="h-52" /> : d.recent_sales.length === 0 ? <p className="text-[14px] text-muted">Nenhuma venda registrada.</p> : (
        <ul className="-mx-2">
          {d.recent_sales.map((s) => (
            <li key={s.id}>
              <Link to={`/vendas/${s.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                <CardImage path={s.thumb} alt="" className="h-12 w-[34px] shrink-0 rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-medium">{s.cards.join(', ')}</span>
                  <span className="block text-[12.5px] text-subtle">{refOf('sale', s.ref)} · {day(s.occurred_on)} · {s.created_by_name}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="tabular block text-[14.5px] font-semibold">{money(s.gross)}</span>
                  <span className={cx('tabular block text-[12.5px]', s.profit < 0 ? 'text-danger' : 'text-success')}>{s.profit < 0 ? 'prejuízo ' : 'lucro '}{money(s.profit)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function TopCards({ d, className }: { d?: Data; className?: string }) {
  return (
    <Panel title="Cartas com maior lucro" action={<Hint text="Lucro por carta no período: preço de venda menos custo e a parte das despesas da venda." />} className={className}>
      {!d ? <Skeleton className="h-52" /> : d.top_cards.length === 0 ? <p className="text-[14px] text-muted">Nenhuma venda no período.</p> : (
        <ol className="-mx-2">
          {d.top_cards.map((t, i) => (
            <li key={t.id}>
              <Link to={`/estoque/${t.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                <span className="tabular w-4 text-[13px] font-semibold text-subtle">{i + 1}</span>
                <CardImage path={t.front_path} alt="" className="h-11 w-8 shrink-0 rounded" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{t.name}</span>
                  <span className="block text-[12.5px] text-subtle">{plural(t.units, 'unidade', 'unidades')} · {money(t.revenue)} em vendas</span>
                </span>
                <span className={cx('tabular shrink-0 text-[14px] font-semibold', t.profit < 0 ? 'text-danger' : 'text-success')}>{money(t.profit)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}

function RecentExpenses({ d, className }: { d?: Data; className?: string }) {
  return (
    <Panel title="Últimas despesas" action={<Link to="/despesas" className="text-[13px] font-semibold text-accent-text hover:underline">Ver todas</Link>} className={className}>
      {!d ? <Skeleton className="h-40" /> : d.recent_expenses.length === 0 ? <p className="text-[14px] text-muted">Nenhuma despesa registrada.</p> : (
        <ul className="space-y-2.5">
          {d.recent_expenses.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="min-w-0">
                <span className="block truncate font-medium">{e.description || expenseLabel(e.category)}</span>
                <span className="block text-[12.5px] text-subtle">{expenseLabel(e.category)} · {dayShort(e.occurred_on)} · {e.actor}</span>
              </span>
              <span className="tabular shrink-0 font-medium">{money(e.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

const MOVE: Record<string, string> = { entry: 'Entrada', trade_in: 'Entrou por troca', trade_out: 'Saiu em troca', sale: 'Vendida', sale_cancel: 'Venda cancelada', reserve: 'Reservada', release: 'Reserva liberada', write_off: 'Baixa', write_off_undo: 'Baixa desfeita', void: 'Entrada cancelada' }

/** Consecutive moves of the same card, kind and day become one line ("Pikachu · 6 unidades"). */
function groupMoves(list: Data['recent_moves']) {
  const out: (Data['recent_moves'][number] & { count: number })[] = []
  for (const m of list) {
    const last = out.at(-1)
    if (last && last.card_id === m.card_id && last.kind === m.kind && last.occurred_on === m.occurred_on) last.count++
    else out.push({ ...m, count: 1 })
  }
  return out
}

function RecentMoves({ d, className }: { d?: Data; className?: string }) {
  return (
    <Panel title="Movimentações do estoque" action={<Link to="/relatorios?relatorio=movements" className="text-[13px] font-semibold text-accent-text hover:underline">Relatório</Link>} className={className}>
      {!d ? <Skeleton className="h-40" /> : (
        <ul className="space-y-2.5">
          {groupMoves(d.recent_moves).slice(0, 6).map((m) => (
            <li key={m.id} className="text-[14px]">
              <Link to={`/estoque/${m.card_id}`} className="block hover:text-accent-text">
                <span className="block truncate font-medium">{m.name} <span className="font-normal text-subtle">{m.count > 1 ? `${m.count} unidades` : refOf('unit', m.unit_ref)}</span></span>
                <span className="block text-[12.5px] text-subtle">{MOVE[m.kind] ?? m.kind} · {dayShort(m.occurred_on)} · {m.actor}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Alerts({ d, className }: { d?: Data; className?: string }) {
  const items = d
    ? ([
        d.alerts.reserved_stale > 0 && { icon: Clock, text: `${plural(d.alerts.reserved_stale, 'carta reservada', 'cartas reservadas')} há mais de 7 dias`, to: '/estoque?status=reserved' },
        d.alerts.loss_sales > 0 && { icon: TrendingDown, text: `${plural(d.alerts.loss_sales, 'venda', 'vendas')} com prejuízo no período`, to: '/vendas' },
        d.alerts.stale_stock > 0 && { icon: PackageOpen, text: `${plural(d.alerts.stale_stock, 'unidade parada', 'unidades paradas')} há mais de 120 dias`, to: '/estoque?ordem=name' },
        d.alerts.no_photo > 0 && { icon: Camera, text: `${plural(d.alerts.no_photo, 'carta', 'cartas')} em estoque sem foto`, to: '/estoque' },
      ].filter(Boolean) as { icon: typeof Clock; text: string; to: string }[])
    : []
  return (
    <Panel title="Alertas" className={className}>
      {!d ? <Skeleton className="h-40" /> : items.length === 0 ? <p className="rounded-2xl bg-success-soft p-4 text-[14px] text-success">Nenhum alerta no momento.</p> : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.text}>
              <Link to={i.to} className="group flex items-center gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-3 py-2.5 text-[13.5px]">
                <i.icon aria-hidden className="size-4 shrink-0 text-warning" />
                <span className="flex-1">{i.text}</span>
                <ArrowRight aria-hidden className="size-3.5 text-subtle transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Team({ d, className }: { d?: Data; className?: string }) {
  return (
    <Panel title="Equipe no período" className={className}>
      {!d ? <Skeleton className="h-36" /> : (
        <ul className="divide-y divide-line">
          {d.admins.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-[12px] font-bold text-[#0b1218]">{a.name.split(/\s+/).map((s) => s[0]).slice(0, 2).join('').toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-medium">{a.name}</span>
                <span className="block text-[12.5px] text-subtle">{a.last_at ? `última ação ${relative(a.last_at)}` : 'sem operações'}</span>
              </span>
              <span className="tabular text-right text-[13px]">
                <span className="block font-semibold">{plural(a.ops, 'operação', 'operações')}</span>
                <span className="block text-subtle">{plural(a.sales, 'venda', 'vendas')}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Activity({ d, className }: { d?: Data; className?: string }) {
  return (
    <Panel title="Histórico recente" action={<Link to="/historico" className="text-[13px] font-semibold text-accent-text hover:underline">Histórico completo</Link>} className={className}>
      {!d ? <Skeleton className="h-48" /> : (
        <ul className="-mx-2">
          {d.activity.map((a) => {
            const href = auditHref(a)
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">{ACTION_LABEL[a.action] ?? a.action}</span>
                  <span className="block truncate text-[12.5px] text-subtle">{describeAudit(a)} · {a.actor ?? 'sistema'}</span>
                </span>
                <time className="shrink-0 text-[12px] text-subtle" dateTime={a.created_at} title={dateTime(a.created_at)}>{relative(a.created_at)}</time>
              </>
            )
            return <li key={a.id}>{href ? <Link to={href} className="flex gap-3 rounded-xl px-2 py-1.5 hover:bg-surface-2/60">{body}</Link> : <div className="flex gap-3 px-2 py-1.5">{body}</div>}</li>
          })}
        </ul>
      )}
    </Panel>
  )
}
