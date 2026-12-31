import api from './api'

export type RedemptionRequest = {
    portfolioId: number
    assetId: number
    transactionDate: string
    total: boolean
    amount: string | null
    confirmResident: boolean
}

export type RedemptionPreview = {
    brokerId: number
    applicationDate: string
    balance: number
    gross: number | null
    cost: number | null
    earnings: number | null
    remaining: number | null
    taxes: { ir: number; iof: number; net: number } | null
    restriction: string | null
    reference: string | null
}

const path = '/transactions/redemptions'

export async function previewRedemption(request: RedemptionRequest, signal: AbortSignal) {
    return (await api.post<RedemptionPreview>(path + '/preview', request, { signal })).data
}

export async function confirmRedemption(request: RedemptionRequest, reference: string) {
    await api.post(path, { ...request, reference })
}
