import { describe, expect, it } from 'vitest'
import { dateBR, quantity, reviewRows, selectionText, totalBRL } from './b3IncomeReview'
import type { B3IncomeRow } from '../types/b3Income'

describe('Conferência de proventos', () => {
  it.each([['2026-12-31', '31/12/2026'], ['2027-01-01','01/01/2027'],
    ['2028-02-29', '29/02/2028'], ['2028-03-01','01/03/2028']])('preserva o dia civil em %s', (iso, br) => {
    expect(dateBR(iso)).toBe(br)
    expect(dateBR('Data ' + iso + ' a 2027-01-01.')).toBe('Data ' + br + ' a 01/01/2027.')
  })
  it('distingue singular, plural e seleção vazia', () => {
    expect(quantity(1,'evento identificado','eventos identificados')).toBe('1 evento identificado')
    expect(quantity(5,'evento identificado','eventos identificados')).toBe('5 eventos identificados')
    expect([0,1,8].map(selectionText)).toEqual(['Nenhum registro selecionado','1 registro selecionado','8 registros selecionados'])
  })
  it('soma os valores decimais antes de arredondar e distingue ausência de zero', () => {
    expect(totalBRL(['0.004','0.004'])).toMatch(/0,01$/)
    expect(totalBRL(['9007199254740992.01','0.02'])).toMatch(/9\.007\.199\.254\.740\.992,03$/)
    expect(totalBRL([null])).toBe('—')
    expect(totalBRL([])).toMatch(/0,00$/)
  })
  it('só inclui o crédito com diferença enquanto há autorização individual', () => {
    const item: B3IncomeRow = { excelRow: 2, movement: 'JCP', product: 'TEST3', type: 'JCP',
      paymentDate: '2027-01-01', institution: 'Teste', creditedAmount: 8.5, quantity: 10, unitPrice: 1, errors: [], warnings: [] }
    const check = { excelRow: 2, status: 'REVIEW_AMOUNT' as const, expectedAmount: 10, assetId: 1, ticker: 'TEST3', messages: [] }
    for (const authorized of [false, true, false]) {
      const [row] = reviewRows([item], [check], { 2: authorized })
      expect(row.selected).toBe(authorized)
      expect(row.ready).toBe(authorized)
      expect(row.pending).toBe(!authorized)
      expect(row.net).toBe(8.5)
    }
    for (const status of ['BLOCKED','POSSIBLE_DUPLICATE'] as const) {
      expect(reviewRows([item], [{ ...check, status }], { 2: true })[0].selected).toBe(false)
    }
  })
})
