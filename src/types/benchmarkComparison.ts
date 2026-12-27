export type BenchmarkStatus = 'AVAILABLE' | 'NO_BASE' | 'GAP' | 'PENDING' | 'PROVIDER_UNAVAILABLE'

export interface BenchmarkComparisonPointResponse {
    date: string
    portfolioReturn: number
    originalPortfolioReturn?: number
    portfolioIncomplete?: boolean
    cdiStatus?: BenchmarkStatus
    ibovStatus?: BenchmarkStatus
    cdiReturn: number | null
    ibovReturn: number | null
}
