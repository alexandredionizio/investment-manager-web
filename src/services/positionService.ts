import api from './api'
import type {
    PositionMarketResponse,
    PositionResponse,
} from '../types/position'

export async function findPositions(
    portfolioId: number,
    trace?: string,
    includeFixedIncome = false,
): Promise<PositionResponse[]> {
    const response = await api.get<PositionResponse[]>(
        `/portfolios/${portfolioId}/positions`,
        includeFixedIncome ? { params: { includeFixedIncome } } : trace ? { headers: { 'X-Dashboard-Trace': trace } } : undefined,
    )

    return response.data
}

export async function findMarketPositions(
    portfolioId: number,
    trace?: string,
): Promise<PositionMarketResponse[]> {
    const response = await api.get<PositionMarketResponse[]>(
        `/portfolios/${portfolioId}/positions/valuations`,
        trace ? { headers: { 'X-Dashboard-Trace': trace } } : undefined,
    )

    return response.data
}
