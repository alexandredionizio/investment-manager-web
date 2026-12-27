import { describe, expect, it } from 'vitest'
import { compareValuations, summarizeValuations, benchmarkAvailability } from './valuation'
import { validValuation } from './dashboardService'
import type { PositionMarketResponse } from '../types/position'
const priced: PositionMarketResponse = { assetId: 1, assetTicker: 'BTC', quantity: 0.1, averagePrice: 100, totalCost: 100,
    currentPrice: 1500, currentValue: 150, profitLoss: 50, profitabilityPercent: 50, valuationStatus: 'AVAILABLE' }
const missing: PositionMarketResponse = { ...priced, assetId: 2, assetTicker: 'SOL', totalCost: 500,
    currentPrice: null, currentValue: null, profitLoss: null, profitabilityPercent: null, valuationStatus: 'UNAVAILABLE', reason: 'Sem suporte' }
describe('valuation consolidation', () => {
    const indicative = { source: 'Brapi pública', unitPrice: 1500.1, value: 150.01 }
    it('substitui apenas o preço defasado, sem recalcular o resultado oficial', () => {
        const rows: PositionMarketResponse[] = [
            { ...priced, quoteStatus: 'STALE', indicative },
            { ...priced, assetId: 3, quoteStatus: 'CURRENT', indicative },
        ]
        expect(compareValuations(rows)).toEqual({ used: 1, stale: 1, principal: 300, estimate: 300.01, difference: 0.01 })
        expect(summarizeValuations(rows).profit).toBe(100)
    })
    it('não exibe total sem cobertura e só compara duas avaliações completas', () => {
        const row: PositionMarketResponse = { ...missing, quoteStatus: 'INDICATIVE', indicative }
        expect(compareValuations([row, priced])).toEqual({ used: 1, stale: 0, principal: null, estimate: 300.01, difference: null })
        expect(compareValuations([row, missing])).toEqual({ used: 1, stale: 0, principal: null, estimate: null, difference: null })
        expect(compareValuations([{ ...row, indicative: { ...indicative, unitPrice: -1 } }]).used).toBe(0)
    })
    it('uses only evaluated costs for the evaluated return and keeps full accounting', () => {
        expect(summarizeValuations([priced, missing])).toEqual({ partial: true, estimated: false, value: 150, profit: 50,
            totalCost: 600, missingCost: 500, percent: 50 })
    })
    it('distinguishes entirely unpriced portfolio from no positions', () => {
        expect(summarizeValuations([missing]).value).toBeNull()
        expect(summarizeValuations([missing]).profit).toBeNull()
        expect(summarizeValuations([]).value).toBe(0)
    })
    it('identifies contractual estimates without adding paid income', () => {
        const result = summarizeValuations([{ ...priced, valuationStatus: 'ESTIMATED', valuationMethod: 'CONTRACTUAL' }])
        expect(result.estimated).toBe(true)
        expect(result.value).toBe(150)
    })
    it('validates unavailable nulls and rejects fictional zero price for unavailable state', () => {
        expect(validValuation(missing)).toBe(true)
        expect(validValuation({ ...missing, currentValue: 0 })).toBe(false)
        expect(validValuation({ ...priced, currentValue: null })).toBe(false)
    })
    it('distinguishes full, partial, and absent CDI coverage', () => {
        expect(benchmarkAvailability([0, 0.01], 'CDI')).toBeNull()
        expect(benchmarkAvailability([null, 0.01], 'CDI')).toContain('parcialmente')
        expect(benchmarkAvailability([null, null], 'CDI')).toContain('sem base')
    })
})
