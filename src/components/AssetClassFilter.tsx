import { useEffect, useState } from 'react'
import { dashboardFresh, onDashboardChange } from '../services/dashboardCache'
import { findReturnsByClass } from '../services/classReturnService'
import { classBreakdown, marketTotal, variationFromCost, type ClassKey } from '../services/assetClassBreakdown'
import type { ClassReturnResponse, HistoricalReturn, ReturnPeriod } from '../services/classReturnService'
import type { ReactNode } from 'react'
import type { PositionMarketResponse } from '../types/position'
import { PartialReturn } from './PartialReturn'
import { PriceReference } from './PriceReference'
import { FixedIncomeName } from './FixedIncomeName'
import { instrumentName, isFixedIncomeContract } from '../utils/fixedIncomeLabel'
import './AssetClassFilter.css'

const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const percent = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'

interface Props {
  positions: PositionMarketResponse[]
  portfolioId?: number
  /** Extra controls for contractual assets, rendered only in Portfolio details. */
  renderAssetDetails?: (position: PositionMarketResponse) => ReactNode
}

const qty = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 8 })
const currency = (n: number | null | undefined) => n === null || n === undefined || !Number.isFinite(n) ? 'Indisponível' : money(n)
const rate = (n: number | null | undefined) => n === null || n === undefined || !Number.isFinite(n) ? 'Indisponível' : `${n > 0 ? '+' : ''}${percent(n)}`

function ReturnCell({ label, item, loading, issue }: { label: string; item?: HistoricalReturn; loading: boolean; issue?: string }) {
  if (loading) return <td data-instrument={label}>Calculando...</td>
  const localDate = (s: string) => s.replace(/(\d{4})-(\d\d)-(\d\d)/g, '$3/$2/$1')
  const interval = item?.startDate && item.endDate ? localDate(`${item.startDate} a ${item.endDate}`) : ''
  if ((item?.status === 'AVAILABLE' || item?.status === 'PARTIAL') && item.totalReturn !== null && Number.isFinite(item.totalReturn)) {
    return <td data-instrument={label} title={`Rentabilidade ponderada por movimentações e proventos. ${interval}`}
      className={item.totalReturn >= 0 ? 'positive' : 'negative'}>
      <span>{rate(item.totalReturn * 100)}</span>
      {item.status === 'PARTIAL' && <PartialReturn series={item} />}
    </td>
  }
  return <td data-instrument={label}><details className="return-reason">
    <summary>Indisponível</summary>
    <small>{localDate(issue || item?.reason || 'Histórico insuficiente.')}{interval && <><br />{interval}</>}</small>
  </details></td>
}

type Snapshot = {
  portfolioId: number
  period: ReturnPeriod
  positions: PositionMarketResponse[]
  classes?: ClassReturnResponse[]
  issue?: string
}

/** Single accessible, expandable class/position table used on both pages. */
export function AssetClassFilter({ positions, portfolioId, renderAssetDetails }: Props) {
  const [returnPeriod, setReturnPeriod] = useState<ReturnPeriod>('ALL')
  const [snapshot, setSnapshot] = useState<Snapshot>()
  useEffect(() => {
    if (!portfolioId || !positions.length) return
    let generation = 0
    async function refresh() {
      if (!portfolioId) return
      const current = ++generation
      const scope = { portfolioId, period: returnPeriod, positions }
      try {
        const classes = await findReturnsByClass(portfolioId, returnPeriod)
        if (current === generation) setSnapshot({ ...scope, classes })
      } catch {
        if (current === generation) setSnapshot({ ...scope, issue: 'Falha ao consultar a rentabilidade histórica.' })
      }
    }
    queueMicrotask(() => { if (!generation) void refresh() })
    const focus = () => {
      if (!document.hidden && !dashboardFresh(portfolioId, 'classes', returnPeriod)) void refresh()
    }
    const unsubscribe = onDashboardChange(id => {
      if (id === undefined || id === portfolioId) void refresh()
    })
    window.addEventListener('focus', focus)
    document.addEventListener('visibilitychange', focus)
    return () => {
      generation++
      unsubscribe()
      window.removeEventListener('focus', focus)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [portfolioId, returnPeriod, positions])

  const result = snapshot && snapshot.portfolioId === portfolioId && snapshot.positions === positions &&
    snapshot.period === returnPeriod ? snapshot : undefined
  const query = { loading: !!portfolioId && positions.length > 0 && !result,
    issue: portfolioId ? result?.issue : 'Carteira não identificada.' }
  const [expanded, setExpanded] = useState<ClassKey[]>([])
  const breakdown = classBreakdown(positions)
  const hasStale = positions.some(p => p.quoteStatus === 'STALE')
  const total = marketTotal(positions)
  const cost = positions.reduce((sum, p) => sum + p.totalCost, 0)
  const allExpanded = breakdown.every(group => expanded.includes(group.key))
  function toggle(key: ClassKey) {
    setExpanded(previous => previous.includes(key) ? previous.filter(v => v !== key) : [...previous, key])
  }
  return (
    <section className="asset-class-filter" aria-label="Posições por classe de ativo">
      <div className="asset-class-filter-top">
        <div>
          <strong>Distribuição por classe</strong>
          <p>{positions.length} {positions.length === 1 ? 'ativo' : 'ativos'} em {breakdown.length} {breakdown.length === 1 ? 'classe' : 'classes'}</p>
        </div>
        <div className="asset-class-controls">
          <label htmlFor="asset-class-period">Rentabilidade</label>
          <select id="asset-class-period" value={returnPeriod} onChange={event => setReturnPeriod(event.target.value as typeof returnPeriod)}>
            <option value="ONE_MONTH">1M</option>
            <option value="ONE_YEAR">12M</option>
            <option value="ALL">Total</option>
          </select>
        <button type="button" onClick={() => setExpanded(allExpanded ? [] : breakdown.map(c => c.key))}>
          {allExpanded ? 'Recolher todas' : 'Expandir todas'}
        </button>
        </div>
      </div>
      {total === null && <p className="asset-class-note">Percentuais indisponíveis: existem posições sem avaliação de mercado completa.</p>}
      <div className="asset-class-scroll" tabIndex={0} role="region" aria-label="Valores e rentabilidade por classe">
        <table className="asset-class-table">
          <thead>
            <tr><th scope="col">Classe / Ativo</th><th scope="col">Ativos / Quantidade</th><th scope="col">Preço médio</th><th scope="col">{hasStale ? 'Preço de referência' : 'Preço atual'}</th><th scope="col">Custo total</th><th scope="col">{hasStale ? 'Valor avaliado' : 'Valor atual'}</th><th scope="col">Resultado</th><th scope="col" title="Variação das posições atuais em relação ao custo: (valor atual - custo) / custo. Não inclui proventos recebidos.">Variação</th><th scope="col" title="Rentabilidade histórica ponderada, neutralizando compras/vendas e considerando proventos no período selecionado.">Rentabilidade ({returnPeriod === 'ONE_MONTH' ? '1M' : returnPeriod === 'ONE_YEAR' ? '12M' : 'Total'})</th><th scope="col">% carteira</th></tr>
          </thead>
          {breakdown.map(group => {
            const history = result?.classes?.find(item => item.assetClass === group.key)
            const assets = new Map(history?.assets?.map(a => [a.assetId, a]))
            const isExpanded = expanded.includes(group.key)
            return (
              <tbody key={group.key}>
                <tr className="asset-class-summary">
                  <th scope="row" className="asset-class-name-cell">
                    <button type="button" className="asset-class-toggle" aria-expanded={isExpanded} onClick={() => toggle(group.key)}>
                      <span aria-hidden="true">{isExpanded ? '⌄' : '›'}</span> {group.label}
                    </button>
                  </th>
                  <td>{group.count} {group.count === 1 ? 'ativo' : 'ativos'}</td>
                  <td colSpan={2}>—</td>
                  <td>{money(group.items.reduce((sum, p) => sum + p.totalCost, 0))}</td>
                  <td>{currency(group.value)}</td>
                  <td>{group.value !== null && group.items.every(p => Number.isFinite(p.profitLoss)) ? money(group.items.reduce((sum, p) => sum + p.profitLoss!, 0)) : 'Indisponível'}</td>
                  {(() => {
                    const cost = group.items.reduce((sum, p) => sum + p.totalCost, 0)
                    const variation = variationFromCost(cost, group.value)
                    return <td title="Variação sobre custo; não inclui proventos recebidos." className={variation === null ? '' : variation >= 0 ? 'positive' : 'negative'}>{rate(variation)}</td>
                  })()}
                  <ReturnCell label={group.label} item={history} {...query} />
                  <td><strong>{group.percent === null ? '—' : percent(group.percent)}</strong></td>
                </tr>
                {isExpanded && [...group.items].sort((a, b) => instrumentName(a).localeCompare(instrumentName(b), 'pt-BR', { sensitivity: 'base' })).map(position => {
                  const share = total !== null && total > 0 && position.currentValue !== null && position.valuationStatus !== 'UNAVAILABLE' ? position.currentValue / total * 100 : null
                  const gain = position.profitLoss
                  const contract = isFixedIncomeContract(position.fixedIncome)
                  return (
                    <tr key={position.assetId} className="asset-class-position">
                      <th scope="row" className="asset-class-ticker">
                        <FixedIncomeName ticker={position.assetTicker} info={position.fixedIncome} />
                        {(position.valuationMethod === 'MARKET' || position.source === 'Brapi') && <PriceReference position={position} />}
                        {(position.valuationStatus === 'UNAVAILABLE' || position.source === 'Brapi') && position.reason && (
                          <small className="asset-class-unavailable-reason">{position.reason}</small>
                        )}
                        {renderAssetDetails && (position.assetType === 'FIXED_INCOME' || position.assetType === 'TREASURE') && <div className="asset-class-contract">{renderAssetDetails(position)}</div>}
                      </th>
                      <td>{contract ? '—' : qty(position.quantity)}</td>
                      <td>{contract ? '—' : currency(position.averagePrice)}</td>
                      <td>{contract ? '—' : currency(position.currentPrice)}</td>
                      <td>{currency(position.totalCost)}</td>
                      <td>{currency(position.currentValue)}</td>
                      <td className={gain === null ? '' : gain >= 0 ? 'positive' : 'negative'}>{gain !== null && gain > 0 ? '+' : ''}{currency(gain)}</td>
                      <td title="Variação sobre custo; não inclui proventos recebidos." className={gain === null ? '' : gain >= 0 ? 'positive' : 'negative'}>{rate(position.profitabilityPercent)}</td>
                      <ReturnCell label={instrumentName(position)} item={assets.get(position.assetId)} {...query} />
                      <td>{share === null ? '—' : percent(share)}</td>
                    </tr>
                  )
                })}
              </tbody>
            )
          })}
        </table>
      </div>
      {positions.length > 0 && <div className="asset-class-totals">
        <strong>Total da carteira</strong>
        <span>Custo {currency(cost)}</span>
        <span>Valor {currency(total)}</span>
        <span>Resultado {currency(total === null ? null : total - cost)}</span>
        <span>Variação sobre custo {rate(variationFromCost(cost, total))}</span>
      </div>}
    </section>
  )
}
