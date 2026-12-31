import api from './api'
import { dashboardRead } from './dashboardCache'
import type { ReturnCoverage } from '../types/portfolioReturn'

export type ReturnPeriod = 'ONE_MONTH' | 'ONE_YEAR' | 'ALL'

export interface HistoricalReturn extends ReturnCoverage {
  status: 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE'
  totalReturn: number | null
  reason: string | null
}

export interface ClassReturnResponse extends HistoricalReturn {
  assetClass: string
  assets?: (HistoricalReturn & { assetId: number })[]
}

function valid(item: HistoricalReturn) {
  return item && (item.reason == null || typeof item.reason === 'string') &&
    (item.status === 'PARTIAL' ? Number.isFinite(item.totalReturn) && !!item.startDate && !!item.endDate &&
      !!item.requested && !!item.interruption && !item.interruption.internal &&
      item.startDate <= item.endDate && item.endDate < item.interruption.date && item.interruption.date <= item.requested.endDate
      : item.status === 'AVAILABLE' ? Number.isFinite(item.totalReturn)
      : item.status === 'UNAVAILABLE' && item.totalReturn === null)
}

export async function findReturnsByClass(portfolioId: number, period: ReturnPeriod): Promise<ClassReturnResponse[]> {
  return dashboardRead(portfolioId, 'classes', () => loadClasses(portfolioId, period), period)
}

async function loadClasses(portfolioId: number, period: ReturnPeriod) {
  const response = await api.get<ClassReturnResponse[]>(`/portfolios/${portfolioId}/returns/by-class`, { params: { period } })
  if (!Array.isArray(response.data) || response.data.some(item =>
    !valid(item) || typeof item.assetClass !== 'string' ||
    (item.assets != null && (!Array.isArray(item.assets) || item.assets.some(a => !valid(a) || !Number.isInteger(a.assetId)))))) {
    throw new Error('Resposta de rentabilidade por classe inválida')
  }
  return response.data
}
