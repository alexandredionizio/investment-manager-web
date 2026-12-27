import type { PositionMarketResponse } from '../types/position'
import { dateMillis, fullDateLabel } from '../utils/chartDateRange'

const local = (value: string) => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })

export function PriceReference({ position }: { position: PositionMarketResponse }) {
    const { source, referenceTime, sessionDate, fetchedAt } = position
    if (!source || position.valuationStatus === 'UNAVAILABLE') return null
    const session = sessionDate && dateMillis(sessionDate)
    return <small className="price-reference">
        {position.quoteStatus === 'STALE' && 'Defasada · '}{source}
        {session && Number.isFinite(session) ? ' · Pregão de ' + fullDateLabel(session)
            : referenceTime && Number.isFinite(Date.parse(referenceTime)) ? ' em ' + local(referenceTime)
            : ' · Referência indicativa. Data do fechamento não informada'}
        {fetchedAt && Number.isFinite(Date.parse(fetchedAt)) && ' · Coleta em ' + local(fetchedAt) + ' (Brasília)'}
    </small>
}
