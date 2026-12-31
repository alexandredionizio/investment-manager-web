import type { FixedIncomeInfo } from '../types/valuationTerms'
import { fixedIncomeLabel } from '../utils/fixedIncomeLabel'
import './FixedIncomeName.css'

export function FixedIncomeName({ ticker, info }: { ticker: string; info?: FixedIncomeInfo | null }) {
    const label = fixedIncomeLabel(info)
    if (!label) return <strong>{ticker}</strong>
    return <span className="fixed-income-name" title={'Código interno: ' + ticker}>
        <strong>{label.primary}</strong>
        {label.secondary && <small>{label.secondary}</small>}
    </span>
}
