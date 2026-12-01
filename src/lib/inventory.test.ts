import { describe, expect, it } from 'vitest'
import { BOM, change, parseMoney, periodRange, saleProfit, splitAmount, toCsv, tradeMath } from './inventory'

describe('periods (São Paulo)', () => {
  // 2026-11-22 02:00 UTC is still 21/11 23:00 in São Paulo
  const now = Date.parse('2026-11-22T02:00:00Z')
  it('builds today, 7d, 30d and month ranges on the local calendar', () => {
    expect(periodRange('today', undefined, now)).toEqual({ from: '2026-11-21', to: '2026-11-21' })
    expect(periodRange('7d', undefined, now)).toEqual({ from: '2026-11-15', to: '2026-11-21' })
    expect(periodRange('30d', undefined, now)).toEqual({ from: '2026-10-23', to: '2026-11-21' })
    expect(periodRange('month', undefined, now)).toEqual({ from: '2026-11-01', to: '2026-11-21' })
    expect(periodRange('year', undefined, now)).toEqual({ from: '2026-01-01', to: '2026-11-21' })
  })
  it('swaps an inverted custom range', () => {
    expect(periodRange('custom', { from: '2026-11-10', to: '2026-11-01' }, now)).toEqual({ from: '2026-11-01', to: '2026-11-10' })
  })
})

describe('money math', () => {
  it('splits like the server: parts always add up to the total', () => {
    expect(splitAmount(90, [150, 50])).toEqual([67.5, 22.5])
    expect(splitAmount(10, [0, 0, 0])).toEqual([3.33, 3.33, 3.34])
    const parts = splitAmount(100, [1, 1, 1, 1, 1, 1, 1])
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10)
  })
  it('trade basis = given cost + cash paid − cash received; estimated value is not profit', () => {
    expect(tradeMath([40, 20], 30, 0, [150, 50])).toMatchObject({ given_cost: 60, cost_basis: 90, realized_gain: 0, allocation: [67.5, 22.5], estimated_difference: 110 })
    expect(tradeMath([10], 0, 25, [15])).toMatchObject({ cost_basis: 0, realized_gain: 15 })
  })
  it('sale profit example from the brief', () => {
    expect(saleProfit(130, 80, 10)).toBe(40)
  })
  it('parses Brazilian money strings', () => {
    expect(parseMoney('R$ 1.234,56')).toBe(1234.56)
    expect(parseMoney('80')).toBe(80)
    expect(parseMoney('12.5')).toBe(12.5)
    expect(parseMoney('abc')).toBeNaN()
  })
  it('compares periods only when there is a base', () => {
    expect(change(150, 100)).toBe(0.5)
    expect(change(10, 0)).toBeNull()
  })
})

describe('CSV', () => {
  it('exports for Excel pt-BR: BOM, semicolons, decimal comma, dd/mm/aaaa, escaped text', () => {
    const csv = toCsv([{ n: 'Pikachu; "VMAX"', v: 1234.5, d: '2026-11-21' }, { n: '=HYPERLINK()', v: 0, d: '2026-01-02' }], [
      { label: 'Carta', value: (r) => r.n },
      { label: 'Valor', value: (r) => r.v, type: 'money' },
      { label: 'Data', value: (r) => r.d, type: 'date' },
    ])
    expect(csv.startsWith(BOM)).toBe(true)
    expect(csv.slice(1).split('\r\n')).toEqual(['Carta;Valor;Data', '"Pikachu; ""VMAX""";1234,50;21/11/2026', "'=HYPERLINK();0,00;02/01/2026"])
  })
})
