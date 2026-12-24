import api from './api'

import type {
    PortfolioHistoryPeriod,
    PortfolioHistoryResponse,
} from '../types/portfolioHistory'

export async function findPortfolioHistory(
    portfolioId: number,
    period: PortfolioHistoryPeriod,
    startDate?: string,
    endDate?: string,
    trace?: string,
): Promise<PortfolioHistoryResponse> {

    const params: {
        period: PortfolioHistoryPeriod
        startDate?: string
        endDate?: string
    } = {
        period,
    }

    if (period === 'CUSTOM') {
        params.startDate = startDate
        params.endDate = endDate
    }

    const response =
        await api.get<PortfolioHistoryResponse>(
            `/portfolios/${portfolioId}/history`,
            {
                params,
                headers: trace ? { 'X-Dashboard-Trace': trace } : undefined,
            },
        )

    return response.data
}
