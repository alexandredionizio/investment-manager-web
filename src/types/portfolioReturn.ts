export interface PortfolioReturnSeriesPoint {
    date: string;
    dailyReturn: number;
    cumulativeReturn: number;
}

export interface ReturnCoverage {
    status?: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE'
    requested?: { startDate: string; endDate: string }
    startDate: string | null
    endDate: string | null
    interruption?: {
        date: string
        ticker?: string
        internal?: boolean
        reason: 'PUBLICATION_PENDING' | 'SESSION_MISSING' | 'ASSET_MISSING' | 'SUSPENDED' | 'NO_TRADE'
    }
}

export interface PortfolioReturnResponse extends ReturnCoverage {
    portfolioId: number;
    startDate: string;
    endDate: string;
    incomplete?: boolean;
    totalReturn: number | null;
    points: PortfolioReturnSeriesPoint[];
}