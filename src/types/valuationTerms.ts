export type FixedIncomeInfo = {
    instrument: string
    issuer?: string | null
    rateType: string | null
    annualRate: number | null
    cdiPercent: number | null
    liquidity?: string | null
    maturityDate: string | null
    identifier?: string | null
}

export type Terms = {
    issuer?: string; identifier?: string; liquidity?: string; applicationId?: string
    instrument: string; maturityDate: string; applicationDate: string | null
    rateType: string | null; dayCount: string | null; annualRate: number | null
    cdiPercent: number | null; ipcaLagMonths: number | null; conversionDate: string | null
    brazilResidentIndividual: boolean; bulletPaymentConfirmed: boolean
}
export const empty: Terms = { instrument: '', maturityDate: '', applicationDate: null, rateType: null,
    dayCount: null, annualRate: null, cdiPercent: null, ipcaLagMonths: null,
    conversionDate: null, brazilResidentIndividual: false, bulletPaymentConfirmed: false }
