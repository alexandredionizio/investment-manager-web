export interface PortfolioReturnSeriesPoint {
    date: string;
    dailyReturn: number;
    cumulativeReturn: number;
}

export interface PortfolioReturnResponse {
    interruption?: {
        date: string
        reason: 'PUBLICATION_PENDING' | 'SESSION_MISSING' | 'ASSET_MISSING' | 'SUSPENDED' | 'NO_TRADE'
    }
    portfolioId: number;
    startDate: string;
    endDate: string;
    incomplete?: boolean;
    totalReturn: number | null;
    points: PortfolioReturnSeriesPoint[];
}