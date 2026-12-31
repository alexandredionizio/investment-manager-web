import type { FixedIncomeInfo } from './valuationTerms'

export interface PositionResponse {
    fixedIncome?: FixedIncomeInfo | null
    assetId: number
    assetTicker: string
    quantity: number
    averagePrice: number
    totalCost: number
}

export interface IndicativePrice {
    unitPrice: number
    value: number
    source: string
    sessionDate?: string | null
    fetchedAt?: string | null
}

export interface PositionMarketResponse {
    fixedIncome?: FixedIncomeInfo | null
    quoteStatus?: 'CURRENT' | 'STALE' | 'INDICATIVE' | 'UNAVAILABLE'
    indicative?: IndicativePrice | null
    assetId: number
    assetTicker: string
    quantity: number
    averagePrice: number
    totalCost: number

    assetType?: import('./asset').AssetType
    valuationStatus?: 'AVAILABLE' | 'ESTIMATED' | 'UNAVAILABLE'
    valuationMethod?: 'MARKET' | 'CONTRACTUAL' | null
    sessionDate?: string | null
    fetchedAt?: string | null
    referenceTime?: string | null
    source?: string | null
    reason?: string | null
    netValue?: number | null
    currentPrice: number | null
    currentValue: number | null
    profitLoss: number | null
    profitabilityPercent: number | null
}
