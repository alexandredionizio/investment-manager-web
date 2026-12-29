import type { ReturnCoverage } from '../types/portfolioReturn'
import './PartialReturn.css'

const date = (s: string) => s.split('-').reverse().join('/')
const reasons = {
  PUBLICATION_PENDING: 'Publicação pendente',
  SESSION_MISSING: 'Pregão sem cobertura',
  ASSET_MISSING: 'Cotação ausente',
  SUSPENDED: 'Negociação suspensa',
  NO_TRADE: 'Sem negociação',
}

export function PartialReturn({ series }: { series: ReturnCoverage }) {
  const { requested, startDate, endDate, interruption: gap } = series
  if (!startDate || !endDate || series.status !== 'PARTIAL') return null
  return <details className="partial-return">
    <summary>Parcial até {date(endDate)}</summary>
    <div>
      {requested && <p>Solicitado de {date(requested.startDate)} a {date(requested.endDate)}</p>}
      <p>Calculado de {date(startDate)} a {date(endDate)}</p>
      {gap && <p>{gap.ticker && `${gap.ticker} · `}{reasons[gap.reason]} em {date(gap.date)}</p>}
    </div>
  </details>
}
