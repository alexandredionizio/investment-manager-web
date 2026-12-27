import type { PositionMarketResponse } from '../types/position'
import { alternativeFor, compareValuations } from '../services/valuation'
import { PriceReference } from './PriceReference'

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function IndicativeComparison({ positions }: { positions: PositionMarketResponse[] }) {
    const { used, stale, principal, estimate, difference } = compareValuations(positions)
    if (!used) return null
    const undated = positions.filter(p => alternativeFor(p) && !p.indicative?.sessionDate)
    return <article className="indicative-comparison">
        <details>
            <summary>
                <span>Patrimônio indicativo</span>
                <strong>{estimate === null ? 'Avaliação incompleta' : money.format(estimate)}</strong>
                <span>{used === 1 ? '1 referência indicativa' : used + ' referências indicativas'} · Comparar avaliações</span>
            </summary>
            <dl>
                <div><dt>Patrimônio com preços datados</dt><dd>{principal === null ? 'Incompleto' : money.format(principal)}</dd></div>
                <div><dt>Diferença indicativa</dt><dd>{difference === null ? 'Indisponível' :
                    (difference > 0 ? '+' : '') + money.format(difference)}</dd></div>
                <div><dt>Ativos defasados</dt><dd>{stale}</dd></div>
            </dl>
            <p>Estimativa separada do histórico, da rentabilidade e dos resultados realizados.</p>
            {undated.length > 0 && <p>Data do fechamento não informada para {undated.map(p => p.assetTicker).join(', ')}.</p>}
            <ul>{positions.map(p => {
                const ref = alternativeFor(p)
                if (!ref && p.quoteStatus !== 'STALE' && p.currentPrice !== null) return null
                return <li key={p.assetId}>
                    <b>{p.assetTicker}</b>
                    <div>{p.currentPrice === null ? 'Sem preço datado' : money.format(p.currentPrice)}
                        <PriceReference position={p} />
                    </div>
                    <div>{ref ? <>
                        Indicativo {money.format(ref.unitPrice)}
                        <PriceReference position={{ ...p, ...ref, valuationStatus: 'AVAILABLE', quoteStatus: 'INDICATIVE',
                            referenceTime: null, sessionDate: ref.sessionDate, fetchedAt: ref.fetchedAt }} />
                    </> : 'Sem indicação disponível'}</div>
                </li>
            })}</ul>
        </details>
    </article>
}
