import { describe, expect, it } from 'vitest'
import { day, formatPhone, fromLocalInput, money, refOf, toLocalInput, whatsappLink } from './format'
import { toAppError } from './errors'
import { safeNext } from '@/pages/auth/Login'

describe('formatting', () => {
  it('formats BRL with tabular-friendly output', () => {
    expect(money(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50')
    expect(money(null)).toBe('—')
  })
  it('round-trips São Paulo wall clock for datetime inputs', () => {
    const iso = '2026-11-10T22:00:00.000Z'
    expect(toLocalInput(iso)).toBe('2026-11-10T19:00')
    expect(fromLocalInput('2026-11-10T19:00')).toBe(iso)
  })
  it('formats phones and builds wa.me links with country code', () => {
    expect(formatPhone('41999990000')).toBe('(41) 99999-0000')
    expect(whatsappLink('(41) 99999-0000', 'oi')).toBe('https://wa.me/5541999990000?text=oi')
  })
})

describe('error mapping', () => {
  it('maps server codes to friendly messages', () => {
    expect(toAppError(new Error('UNIT_UNAVAILABLE')).message).toMatch(/não está mais disponível/)
    // the most specific code wins
    expect(toAppError(new Error('USER_NOT_FOUND')).code).toBe('USER_NOT_FOUND')
    expect(toAppError(new Error('Failed to fetch')).code).toBe('NETWORK')
    expect(toAppError(new Error('Invalid login credentials')).message).toBe('E-mail ou senha incorretos.')
  })
})

describe('references and dates', () => {
  it('formats operation codes and date-only values without timezone shifts', () => {
    expect(refOf('sale', 7)).toBe('V-0007')
    expect(refOf('unit', 31)).toBe('#0031')
    expect(refOf('import', 3)).toBe('E-0003')
    expect(day('2026-11-01')).toBe('01/11/2026')
  })
})

describe('form validation', () => {
  it('login redirect only allows same-site paths', () => {
    expect(safeNext('/vendas/nova')).toBe('/vendas/nova')
    expect(safeNext('//evil.com')).toBe('/painel')
    expect(safeNext('https://evil.com')).toBe('/painel')
    expect(safeNext(null)).toBe('/painel')
  })
})
