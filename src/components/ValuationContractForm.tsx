import { useState } from 'react'
import api from '../services/api'
import { isAxiosError } from 'axios'

import { empty, type Terms } from '../types/valuationTerms'
import ContractFields from './ContractFields'

export default function ValuationContractForm({ portfolioId, assetId, assetType, onSaved }: {
    portfolioId: number; assetId: number; assetType: string; onSaved: () => Promise<void>
}) {
    const [terms, setTerms] = useState<Terms | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [saved, setSaved] = useState(false)
    const treasury = assetType === 'TREASURE'
    const endpoint = '/portfolios/' + portfolioId + '/assets/' + assetId + '/valuation-contract'
    async function open() {
        setBusy(true); setError(''); setSaved(false)
        try { const response = await api.get<Terms | null>(endpoint); setTerms(response.data || { ...empty }) }
        catch { setError('Não foi possível carregar o contrato. Tente novamente.') }
        finally { setBusy(false) }
    }
    async function save(event: React.SubmitEvent<HTMLFormElement>) {
        event.preventDefault(); setBusy(true); setError('')
        try {
            await api.put(endpoint, terms)
            await onSaved(); setTerms(null); setSaved(true)
        } catch (e) {
            setError(isAxiosError(e) && typeof e.response?.data?.message === 'string'
                ? e.response.data.message : 'Não foi possível salvar ou atualizar a avaliação. Confira os dados do contrato.')
        } finally { setBusy(false) }
    }
    return <div>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">Contrato salvo.</p>}
        {!terms ? <button type="button" disabled={busy} onClick={open}>Complementar contrato</button> : <form className="valuation-contract-form" onSubmit={save}>
            <p>Informe somente condições confirmadas no contrato. Cada aplicação de renda fixa deve ter seu próprio ativo, com pagamento único no vencimento.</p>
            <ContractFields terms={terms} treasury={treasury} onChange={setTerms} />
            <button type="submit" disabled={busy}>Salvar contrato</button>
            <button type="button" disabled={busy} onClick={() => setTerms(null)}>Cancelar</button>
        </form>}
    </div>
}
