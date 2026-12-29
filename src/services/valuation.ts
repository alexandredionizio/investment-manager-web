import type { PositionMarketResponse } from '../types/position'

// During a rolling upgrade, isolate undated market prices from older responses too.
export function separateIndicative(p: PositionMarketResponse): PositionMarketResponse {
    if (p.valuationMethod !== 'MARKET' || p.referenceTime || p.sessionDate
        || p.currentValue == null || p.currentPrice == null) return p
    return {
        ...p, currentPrice: null, currentValue: null, profitLoss: null, profitabilityPercent: null,
        valuationStatus: 'UNAVAILABLE', quoteStatus: 'INDICATIVE', source: null,
        indicative: { unitPrice: p.currentPrice, value: p.currentValue, source: p.source ?? 'Fonte não informada', fetchedAt: p.fetchedAt },
    }
}

export function alternativeFor(p: PositionMarketResponse) {
    if (p.quoteStatus !== 'STALE' && p.quoteStatus !== 'INDICATIVE' && p.quoteStatus !== 'UNAVAILABLE') return null
    const ref = p.indicative
    return ref && ref.unitPrice > 0 && Number.isFinite(ref.unitPrice) && ref.value >= 0 && Number.isFinite(ref.value)
        && typeof ref.source === 'string' && ref.source.trim()
        && (ref.sessionDate == null || typeof ref.sessionDate === 'string')
        && (ref.fetchedAt == null || typeof ref.fetchedAt === 'string') ? ref : null
}

// Each position is rounded by the backend in BRL before aggregation.
export function centsTotal(values: (number | null)[]) {
    let cents = 0
    for (const value of values) {
        if (value == null || !Number.isFinite(value)) return null
        cents += Math.round(value * 100)
        if (!Number.isSafeInteger(cents)) return null
    }
    return cents
}

export function compareValuations(positions: PositionMarketResponse[]) {
    const alternatives = positions.map(alternativeFor)
    const used = alternatives.filter(Boolean).length
    const dated = positions.map(p => p.valuationStatus === 'UNAVAILABLE' || p.quoteStatus === 'INDICATIVE'
        || p.quoteStatus === 'UNAVAILABLE' ? null : p.currentValue)
    const principal = centsTotal(dated)
    const estimate = used ? centsTotal(dated.map((value, i) => alternatives[i]?.value ?? value)) : null
    return {
        used, stale: positions.filter(p => p.quoteStatus === 'STALE').length,
        principal: principal === null ? null : principal / 100,
        estimate: estimate === null ? null : estimate / 100,
        difference: estimate === null || principal === null ? null : (estimate - principal) / 100,
    }
}

export function summarizeValuations(positions: PositionMarketResponse[]) {
    const valid = positions.filter(p => p.currentValue !== null && p.profitLoss !== null && p.valuationStatus !== 'UNAVAILABLE')
    const partial = valid.length < positions.length
    const available = valid.length > 0 || positions.length === 0
    const evaluatedCost = valid.reduce((sum, p) => sum + p.totalCost, 0)
    const value = available ? valid.reduce((sum, p) => sum + p.currentValue!, 0) : null
    const profit = available ? valid.reduce((sum, p) => sum + p.profitLoss!, 0) : null
    return {
        partial, estimated: valid.some(p => p.valuationStatus === 'ESTIMATED'),
        totalCost: positions.reduce((sum, p) => sum + p.totalCost, 0),
        missingCost: positions.filter(p => !valid.includes(p)).reduce((sum, p) => sum + p.totalCost, 0),
        value, profit, percent: profit !== null && evaluatedCost > 0 ? profit / evaluatedCost * 100 : null,
    }
}

const reasons = {
    NO_BASE: 'sem cotação na data-base',
    GAP: 'lacuna no histórico',
    PENDING: 'sincronização pendente',
    PROVIDER_UNAVAILABLE: 'fornecedor indisponível',
}

export function benchmarkAvailability(values: (number | null)[], label: string,
    statuses: (import('../types/benchmarkComparison').BenchmarkStatus | undefined)[] = []) {
    if (!values.length || values.every(v => v !== null)) return null
    const missing = new Set(statuses.flatMap(status => status && status !== 'AVAILABLE' ? [reasons[status]] : []))
    if (missing.size) {
        const availability = values.every(v => v === null) ? 'indisponível' : 'parcial'
        return label + ' ' + availability + ' (' + [...missing].join(', ') + ').'
    }
    return values.every(v => v === null)
        ? label + ' indisponível no período: sem base de comparação.'
        : label + ' parcialmente disponível: a curva mostra somente os pontos com dados.'
}
