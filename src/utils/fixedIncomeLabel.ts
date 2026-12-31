import type { FixedIncomeInfo } from '../types/valuationTerms'

const rate = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 })

export function remuneration(info?: FixedIncomeInfo | null) {
    if (info?.rateType === 'CDI_PERCENT' && info.cdiPercent != null && Number.isFinite(info.cdiPercent))
        return rate.format(info.cdiPercent) + '% do CDI'
    if (info?.annualRate == null || !Number.isFinite(info.annualRate)) return ''
    const annual = rate.format(info.annualRate) + '% a.a.'
    if (info.rateType === 'IPCA_PLUS') return 'IPCA + ' + annual
    return info.rateType === 'PRE_FIXED' ? annual : ''
}

export function isFixedIncomeContract(info?: FixedIncomeInfo | null): info is FixedIncomeInfo {
    return !!info && ['CDB', 'LCI', 'LCA'].includes(info.instrument)
}

export function fixedIncomeLabel(info?: FixedIncomeInfo | null) {
    if (!isFixedIncomeContract(info)) return
    const product = [info.instrument, info.issuer?.trim()].filter(Boolean).join(' ')
    const primary = [product, remuneration(info)].filter(Boolean).join(' · ')
    const liquidity = info.liquidity?.trim().replace(/^liquidez\s+/i, '').replace(/^(Diária|No vencimento)$/i,
        value => value.toLocaleLowerCase('pt-BR'))
    const secondary = [
        liquidity && 'Liquidez ' + liquidity,
        info.maturityDate && 'Vencimento ' + info.maturityDate.split('-').reverse().join('/'),
        info.identifier?.trim(),
    ].filter(Boolean).join(' · ')
    return { primary, secondary }
}

export function instrumentName(item: { assetTicker: string; fixedIncome?: FixedIncomeInfo | null }) {
    const label = fixedIncomeLabel(item.fixedIncome)
    return label ? [label.primary, label.secondary].filter(Boolean).join(' · ') : item.assetTicker
}
