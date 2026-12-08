import type { AuditEntry } from './types'
import { ACQ_LABEL, expenseLabel, money, UNIT_STATUS } from './format'

export const ACTION_LABEL: Record<string, string> = {
  'card.created': 'Carta cadastrada',
  'card.updated': 'Carta editada',
  'unit.updated': 'Unidade corrigida',
  'unit.status': 'Situação alterada',
  'acquisition.created': 'Entrada no estoque',
  'acquisition.cancelled': 'Entrada cancelada',
  'trade.created': 'Troca realizada',
  'sale.created': 'Venda registrada',
  'sale.cancelled': 'Venda cancelada',
  'expense.created': 'Despesa lançada',
  'expense.cancelled': 'Despesa cancelada',
  'team.granted': 'Acesso liberado',
  'team.revoked': 'Acesso removido',
  'import.done': 'Planilha importada',
  'product.created': 'Produto selado cadastrado',
  'listing.created': 'Anúncio criado',
  'listing.updated': 'Anúncio alterado',
  'listing.published': 'Anúncio publicado',
  'listing.unpublished': 'Anúncio retirado do marketplace',
  'settings.contact': 'Contatos da loja alterados',
}

export const ENTITY_LABEL: Record<string, string> = {
  card: 'Cartas',
  unit: 'Unidades',
  acquisition: 'Compras e entradas',
  trade: 'Trocas',
  sale: 'Vendas',
  expense: 'Despesas',
  team: 'Equipe',
  import: 'Importações',
  listing: 'Anúncios',
  settings: 'Configurações da loja',
}

/** One readable line describing what an audit entry changed. */
export function describeAudit(a: AuditEntry): string {
  const d = a.data as Record<string, unknown>
  const num = (k: string) => Number(d[k] ?? 0)
  switch (a.action) {
    case 'acquisition.created':
      return `${ACQ_LABEL[String(d.kind)] ?? 'Entrada'} · ${num('units')} ${num('units') === 1 ? 'unidade' : 'unidades'}${d.kind === 'purchase' ? ` · ${money(num('total'))}` : ''}`
    case 'sale.created':
      return `${num('units')} ${num('units') === 1 ? 'carta' : 'cartas'} · ${money(num('gross'))}`
    case 'trade.created':
      return `${num('given')} entregue(s), ${num('received')} recebida(s)${num('cash_paid') ? ` · pagou ${money(num('cash_paid'))}` : ''}${num('cash_received') ? ` · recebeu ${money(num('cash_received'))}` : ''}`
    case 'expense.created':
      return `${expenseLabel(String(d.category))} · ${money(num('amount'))}`
    case 'sale.cancelled':
    case 'acquisition.cancelled':
    case 'expense.cancelled':
      return `Motivo: ${String(d.reason ?? '—')}`
    case 'unit.status': {
      const b = (d.before as { status?: string })?.status
      const af = (d.after as { status?: string })?.status
      return `${UNIT_STATUS[b as keyof typeof UNIT_STATUS] ?? b} → ${UNIT_STATUS[af as keyof typeof UNIT_STATUS] ?? af}${d.note ? ` · ${String(d.note)}` : ''}`
    }
    case 'unit.updated':
    case 'card.updated': {
      const b = (d.before ?? {}) as Record<string, unknown>
      const af = (d.after ?? {}) as Record<string, unknown>
      const changed = Object.keys(af).filter((k) => JSON.stringify(af[k]) !== JSON.stringify(b[k]) && !k.endsWith('_path') && k !== 'id')
      const names: Record<string, string> = { name: 'nome', pokemon: 'Pokémon', collection: 'coleção', card_number: 'número', language: 'idioma', condition: 'condição', cost: 'custo', notes: 'observações', description: 'descrição', language_note: 'idioma' }
      if (!changed.length) return 'Fotos atualizadas'
      return changed.map((k) => (k === 'cost' ? `custo ${money(Number(b[k]))} → ${money(Number(af[k]))}` : names[k] ?? k)).join(', ')
    }
    case 'import.done':
      return `${num('rows')} linhas · ${num('units')} unidades`
    case 'team.granted':
      return String(d.email ?? '')
    default:
      return ''
  }
}

/** Where an audit entry links to. */
export function auditHref(a: AuditEntry): string | null {
  if (!a.entity_id) return null
  switch (a.entity) {
    case 'card':
      return `/estoque/${a.entity_id}`
    case 'sale':
      return `/vendas/${a.entity_id}`
    case 'acquisition':
    case 'trade':
    case 'import':
      return `/aquisicoes/${a.entity_id}`
    case 'expense':
      return '/despesas'
    case 'listing':
      return '/anuncios'
    case 'settings':
      return '/configuracoes'
    default:
      return null
  }
}
