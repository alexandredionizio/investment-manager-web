import type { AssetType } from '../types/asset'
import type { PositionMarketResponse } from '../types/position'
import { centsTotal } from './valuation'

export type ClassKey = AssetType | 'UNCLASSIFIED'
const assetClasses: { key: ClassKey; label: string }[] = [
  { key: 'STOCK', label: 'Ações' },
  { key: 'FII', label: 'FIIs' },
  { key: 'ETF', label: 'ETFs' },
  { key: 'FIXED_INCOME', label: 'Renda fixa' },
  { key: 'TREASURE', label: 'Tesouro Direto' },
  { key: 'CRYPTO', label: 'Criptomoedas' },
  { key: 'UNCLASSIFIED', label: 'Não classificados' },
]

function classOf(position: PositionMarketResponse): ClassKey {
  return assetClasses.some(item => item.key === position.assetType) ? position.assetType as AssetType : 'UNCLASSIFIED'
}

export function marketTotal(items: PositionMarketResponse[]) {
  const cents = centsTotal(items.map(p => p.valuationStatus === 'UNAVAILABLE' ||
    p.quoteStatus === 'INDICATIVE' || p.quoteStatus === 'UNAVAILABLE' ? null : p.currentValue))
  return cents === null ? null : cents / 100
}

export function classBreakdown(positions: PositionMarketResponse[]) {
  const total = marketTotal(positions)
  return assetClasses.map(({ key, label }) => {
    const items = positions.filter(p => classOf(p) === key)
    const value = marketTotal(items)
    return { key, label, items, count: items.length, value,
      percent: value !== null && total !== null && total > 0 ? value / total * 100 : null }
  }).filter(item => item.count > 0)
}

export const variationFromCost = (cost: number, value: number | null): number | null =>
  value === null || !Number.isFinite(value) || !Number.isFinite(cost) || cost <= 0 ? null : (value - cost) / cost * 100
