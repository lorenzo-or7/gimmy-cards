import { useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { PageTitle, Panel } from '@/components/layout/Panels'
import { PeriodFilter, usePeriod } from '@/components/layout/PeriodFilter'
import { Button, cx, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useQuery } from '@/hooks/useQuery'
import { api } from '@/lib/api'
import { ACQ_LABEL, day, expenseLabel, money, UNIT_STATUS } from '@/lib/format'
import { downloadFile, todaySP, toCsv, type CsvColumn } from '@/lib/inventory'
import type { ReportKind } from '@/lib/types'

type R = Record<string, unknown>
const s = (k: string) => (r: R) => (r[k] ?? '') as string
const n = (k: string) => (r: R) => Number(r[k] ?? 0)
const MOVE: Record<string, string> = { entry: 'Entrada', trade_in: 'Entrada por troca', trade_out: 'Saída por troca', sale: 'Venda', sale_cancel: 'Venda cancelada', reserve: 'Reserva', release: 'Reserva liberada', write_off: 'Baixa', write_off_undo: 'Baixa desfeita', correction: 'Correção de custo', void: 'Entrada cancelada' }
const CASH: Record<string, string> = { sale: 'Venda', purchase: 'Compra de estoque', trade: 'Troca', expense: 'Despesa', reversal: 'Estorno' }
const monthName = (d: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(String(d).slice(0, 10) + 'T12:00:00Z'))

const REPORTS: { kind: ReportKind; label: string; hint: string; period: boolean; cols: CsvColumn<R>[]; total?: (rows: R[]) => string }[] = [
  {
    kind: 'stock', label: 'Estoque', hint: 'Unidades disponíveis e reservadas agora, com custo.', period: false,
    cols: [
      { label: 'Unidade', value: (r) => `#${String(r.ref).padStart(4, '0')}` }, { label: 'Carta', value: s('name') }, { label: 'Pokémon', value: s('pokemon') },
      { label: 'Coleção', value: s('collection') }, { label: 'Número', value: s('card_number') }, { label: 'Idioma', value: s('language') },
      { label: 'Condição', value: s('condition') }, { label: 'Situação', value: (r) => UNIT_STATUS[r.status as keyof typeof UNIT_STATUS] }, { label: 'Custo', value: n('cost'), type: 'money' },
      { label: 'Aquisição', value: s('acquired_on'), type: 'date' }, { label: 'Origem', value: (r) => ACQ_LABEL[String(r.source)] },
    ],
    total: (rows) => `${rows.length} unidades · ${money(rows.reduce((a, r) => a + Number(r.cost), 0))} em custo`,
  },
  {
    kind: 'sales', label: 'Vendas', hint: 'Cada unidade vendida com preço, custo, despesas rateadas e lucro.', period: true,
    cols: [
      { label: 'Data', value: s('occurred_on'), type: 'date' }, { label: 'Venda', value: (r) => `V-${String(r.sale_ref).padStart(4, '0')}` },
      { label: 'Unidade', value: (r) => `#${String(r.unit_ref).padStart(4, '0')}` }, { label: 'Carta', value: s('name') }, { label: 'Coleção', value: s('collection') },
      { label: 'Condição', value: s('condition') }, { label: 'Preço', value: n('price'), type: 'money' }, { label: 'Custo', value: n('cost'), type: 'money' },
      { label: 'Despesas (rateio)', value: n('expenses'), type: 'money' }, { label: 'Lucro', value: (r) => Number(r.price) - Number(r.cost) - Number(r.expenses), type: 'money' },
      { label: 'Responsável', value: s('actor') },
    ],
    total: (rows) => {
      const g = rows.reduce((a, r) => a + Number(r.price), 0)
      const p = rows.reduce((a, r) => a + Number(r.price) - Number(r.cost) - Number(r.expenses), 0)
      return `${rows.length} unidades · receita ${money(g)} · lucro ${money(p)}`
    },
  },
  {
    kind: 'acquisitions', label: 'Aquisições', hint: 'Compras, trocas e entradas de estoque existente.', period: true,
    cols: [
      { label: 'Data', value: s('occurred_on'), type: 'date' }, { label: 'Tipo', value: (r) => ACQ_LABEL[String(r.type)] }, { label: 'Cartas', value: (r) => (r.cards as string[]).join(', ') },
      { label: 'Unidades recebidas', value: n('units_in'), type: 'int' }, { label: 'Unidades entregues', value: n('units_out'), type: 'int' },
      { label: 'Custo de entrada', value: n('cost_in'), type: 'money' }, { label: 'Dinheiro pago', value: n('cash_out'), type: 'money' },
      { label: 'Dinheiro recebido', value: n('cash_in'), type: 'money' }, { label: 'Situação', value: (r) => (r.status === 'cancelled' ? 'Cancelada' : 'Confirmada') }, { label: 'Responsável', value: s('created_by_name') },
    ],
    total: (rows) => `${rows.length} registros · ${money(rows.filter((r) => r.status === 'confirmed').reduce((a, r) => a + Number(r.cash_out), 0))} pagos`,
  },
  {
    kind: 'expenses', label: 'Despesas', hint: 'Despesas ativas por categoria.', period: true,
    cols: [
      { label: 'Data', value: s('occurred_on'), type: 'date' }, { label: 'Categoria', value: (r) => expenseLabel(String(r.category)) }, { label: 'Descrição', value: s('description') },
      { label: 'Valor', value: n('amount'), type: 'money' }, { label: 'Ligada a', value: s('linked') }, { label: 'Responsável', value: s('actor') },
    ],
    total: (rows) => `${rows.length} despesas · ${money(rows.reduce((a, r) => a + Number(r.amount), 0))}`,
  },
  {
    kind: 'result', label: 'Resultado mensal', hint: 'Receita, custos, despesas, lucro e caixa mês a mês.', period: true,
    cols: [
      { label: 'Mês', value: (r) => monthName(String(r.month)) }, { label: 'Receita', value: n('revenue'), type: 'money' }, { label: 'Despesas das vendas', value: n('sale_expenses'), type: 'money' },
      { label: 'Custo das cartas vendidas', value: n('cogs'), type: 'money' }, { label: 'Outras despesas', value: n('other_expenses'), type: 'money' }, { label: 'Baixas', value: n('writeoffs'), type: 'money' },
      { label: 'Ganho em trocas', value: n('trade_gain'), type: 'money' }, { label: 'Lucro realizado', value: n('profit'), type: 'money' }, { label: 'Desembolsos', value: n('disbursements'), type: 'money' },
      { label: 'Entradas de caixa', value: n('cash_in'), type: 'money' }, { label: 'Saídas de caixa', value: n('cash_out'), type: 'money' },
    ],
    total: (rows) => `Lucro no período: ${money(rows.reduce((a, r) => a + Number(r.profit), 0))}`,
  },
  {
    kind: 'movements', label: 'Movimentações', hint: 'Entradas e saídas de cada unidade.', period: true,
    cols: [
      { label: 'Data', value: s('occurred_on'), type: 'date' }, { label: 'Movimento', value: (r) => MOVE[String(r.kind)] ?? String(r.kind) }, { label: 'Unidade', value: (r) => `#${String(r.unit_ref).padStart(4, '0')}` },
      { label: 'Carta', value: s('name') }, { label: 'Valor', value: n('amount'), type: 'money' }, { label: 'Observação', value: s('note') }, { label: 'Responsável', value: s('actor') },
    ],
    total: (rows) => `${rows.length} movimentações`,
  },
  {
    kind: 'cash', label: 'Fluxo de caixa', hint: 'Entradas e saídas de dinheiro registradas.', period: true,
    cols: [
      { label: 'Data', value: s('occurred_on'), type: 'date' }, { label: 'Tipo', value: (r) => CASH[String(r.kind)] ?? String(r.kind) }, { label: 'Descrição', value: s('description') },
      { label: 'Entrada', value: (r) => (r.direction === 'in' ? Number(r.amount) : null), type: 'money' }, { label: 'Saída', value: (r) => (r.direction === 'out' ? Number(r.amount) : null), type: 'money' },
      { label: 'Responsável', value: s('actor') },
    ],
    total: (rows) => `Saldo: ${money(rows.reduce((a, r) => a + (r.direction === 'in' ? 1 : -1) * Number(r.amount), 0))}`,
  },
]

export default function Reports() {
  const [params, setParams] = useSearchParams()
  const kind = (REPORTS.find((r) => r.kind === params.get('relatorio'))?.kind ?? 'result') as ReportKind
  const rep = REPORTS.find((r) => r.kind === kind)!
  const period = usePeriod('month')
  const { from, to } = period.range
  const q = useQuery(`report:${kind}:${rep.period ? `${from}:${to}` : 'now'}`, () => api.report<R>(kind, rep.period ? from : undefined, rep.period ? to : undefined))
  const rows = q.data ?? []
  const pick = (k: string) => setParams((p) => { const x = new URLSearchParams(p); x.set('relatorio', k); return x }, { replace: true })

  const exportCsv = () => {
    const name = `gimmy-${rep.kind}-${rep.period ? `${from}_a_${to}` : todaySP()}.csv`
    downloadFile(name, toCsv(rows, rep.cols))
  }

  return (
    <>
      <PageTitle title="Relatórios">Escolha um relatório e exporte em CSV para abrir no Excel.</PageTitle>
          <div role="tablist" aria-label="Relatório" className="-mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            {REPORTS.map((r) => (
              <button key={r.kind} role="tab" type="button" aria-selected={kind === r.kind} onClick={() => pick(r.kind)} className={cx('h-10 shrink-0 rounded-full border px-4 text-[14px] font-medium transition-colors', kind === r.kind ? 'border-accent bg-accent-soft text-ink' : 'border-line-strong text-muted hover:text-ink')}>
                {r.label}
              </button>
            ))}
          </div>
          <Panel>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-[18px] font-semibold">{rep.label}</h2>
                <p className="text-[14px] text-muted">{rep.hint}</p>
              </div>
              <Button onClick={exportCsv} disabled={!rows.length}><Download className="size-4" /> Exportar para Excel (CSV)</Button>
            </div>
            {rep.period ? <PeriodFilter period={period} className="mb-4" /> : <p className="mb-4 text-[13px] text-subtle">Posição atual do estoque.</p>}
            {q.error && <ErrorState message={q.error} onRetry={q.reload} />}
            {q.loading && !q.data ? (
              <Skeleton className="h-64" />
            ) : rows.length === 0 ? (
              <EmptyState title="Sem dados para este relatório" mascot="sleeping">Mude o período ou registre operações.</EmptyState>
            ) : (
              <>
                {rep.total && <p className="tabular mb-3 text-[14px] font-medium">{rep.total(rows)}</p>}
                <div className="max-h-[520px] overflow-auto rounded-2xl border border-line">
                  <table className="w-full min-w-[720px] text-[13.5px]">
                    <thead className="sticky top-0 z-10 bg-surface text-left text-[12.5px] text-subtle">
                      <tr>{rep.cols.map((c) => <th key={c.label} scope="col" className={cx('px-3 py-2.5 font-medium whitespace-nowrap', (c.type === 'money' || c.type === 'int') && 'text-right')}>{c.label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, 300).map((r, i) => (
                        <tr key={i} className="border-t border-line">
                          {rep.cols.map((c) => {
                            const v = c.value(r)
                            return (
                              <td key={c.label} className={cx('px-3 py-2 whitespace-nowrap', (c.type === 'money' || c.type === 'int') && 'tabular text-right', c.type === 'money' && typeof v === 'number' && v < 0 && 'text-danger')}>
                                {v === null || v === undefined || v === '' ? '—' : c.type === 'money' ? money(Number(v)) : c.type === 'date' ? day(String(v)) : String(v)}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.length > 300 && <p className="mt-2 text-[13px] text-subtle">Mostrando 300 de {rows.length} linhas. O arquivo exportado traz todas.</p>}
              </>
            )}
          </Panel>
    </>
  )
}
