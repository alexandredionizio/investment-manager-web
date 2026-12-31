import { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import { confirmRedemption, previewRedemption } from '../services/redemptionService'
import type { RedemptionPreview, RedemptionRequest } from '../services/redemptionService'
import { userFacingApiMessage } from '../utils/userFacingApiMessage'

type Result = { request: RedemptionRequest; preview?: RedemptionPreview; error?: string }

export function useRedemption(portfolioId: number | null, assetId: number | undefined, transactionDate: string) {
    const [total, setTotal] = useState(true)
    const [amount, setAmount] = useState('')
    const [resident, setResident] = useState(false)
    const [result, setResult] = useState<Result>()
    const [revision, setRevision] = useState(0)
    const valid = total || (/^\d{1,11}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0)
    const request = useMemo(() => portfolioId && assetId && transactionDate && valid
        ? { portfolioId, assetId, transactionDate, total, amount: total ? null : amount, confirmResident: resident }
        : undefined, [portfolioId, assetId, transactionDate, valid, total, amount, resident])

    useEffect(() => {
        if (!request) return
        const controller = new AbortController()
        const timer = setTimeout(async () => {
            try {
                const preview = await previewRedemption(request, controller.signal)
                if (!controller.signal.aborted) setResult({ request, preview })
            } catch (error) {
                if (controller.signal.aborted) return
                const message = axios.isAxiosError(error) ? error.response?.data?.message : null
                setResult({ request, error: userFacingApiMessage(message, 'Não foi possível atualizar o saldo do contrato.') })
            }
        }, request.total ? 0 : 300)
        return () => { clearTimeout(timer); controller.abort() }
    }, [request, revision])

    const current = result?.request === request ? result : undefined
    const preview = current?.preview
    // Keep the balance and broker while typing, never confirm a different amount or lot.
    const contract = result?.request.assetId === assetId && result?.request.portfolioId === portfolioId
        && result?.request.transactionDate === transactionDate ? result.preview : undefined
    const ready = !!(preview?.reference && preview.taxes && !preview.restriction)
    function refresh() {
        setResult(undefined)
        setRevision(value => value + 1)
    }
    function reset() {
        setTotal(true)
        setAmount('')
        setResident(false)
        setResult(undefined)
    }
    async function confirm() {
        if (!ready || !request || !preview?.reference) throw new Error('Prévia indisponível')
        try {
            await confirmRedemption(request, preview.reference)
        } catch (error) {
            refresh()
            throw error
        }
    }
    return { total, setTotal, amount, setAmount, resident, setResident, valid, ready, contract,
        preview, error: current?.error, loading: !!request && !current, refresh, reset, confirm }
}
