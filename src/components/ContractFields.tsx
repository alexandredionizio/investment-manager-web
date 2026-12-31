import type { Terms } from '../types/valuationTerms'

const fixedOptions = [['CDB', 'CDB'], ['LCI', 'LCI'], ['LCA', 'LCA']]
const treasuryOptions = [
    ['TESOURO_SELIC', 'Tesouro Selic'], ['TESOURO_PREFIXADO', 'Tesouro Prefixado'],
    ['TESOURO_PREFIXADO_JUROS', 'Tesouro Prefixado com Juros Semestrais'],
    ['TESOURO_IPCA', 'Tesouro IPCA+'], ['TESOURO_IPCA_JUROS', 'Tesouro IPCA+ com Juros Semestrais'],
    ['TESOURO_RENDA', 'Tesouro RendA+'],
]

export default function ContractFields({ terms, treasury, purchase = false, onChange }: {
    terms: Terms; treasury: boolean; purchase?: boolean; onChange: (terms: Terms) => void
}) {
    function update(key: keyof Terms, value: string | number | boolean | null) {
        const next = { ...terms, [key]: value }
        if (key === 'instrument') next.conversionDate = null
        if (key === 'rateType') {
            next.annualRate = next.cdiPercent = next.ipcaLagMonths = null
            if (value === 'CDI_PERCENT') next.dayCount = 'BUSINESS_252'
        }
        onChange(next)
    }
    const field = (key: keyof Terms, label: string, type: 'date' | 'number', required = true) => <label>
        {label}<input type={type} required={required} readOnly={key === 'applicationDate' && !!terms.applicationId} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined}
            value={String(terms?.[key] ?? '')} onChange={e => update(key, e.target.value === '' ? null : type === 'number' ? Number(e.target.value) : e.target.value)} />
    </label>
    return <>
        <label>Produto<select disabled={!purchase && !!terms.applicationId} required value={terms.instrument} onChange={e => update('instrument', e.target.value)}>
            <option value="">Selecione</option>{(treasury ? treasuryOptions : fixedOptions).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select></label>
        {field('maturityDate', 'Vencimento final', 'date')}
        {treasury && terms.instrument === 'TESOURO_RENDA' && <>
            {field('conversionDate', 'Primeiro pagamento (conversão)', 'date')}
            <p>RendA+: 240 parcelas mensais; vencimento final 239 meses após a conversão. Avaliação disponível somente na acumulação.</p>
        </>}
        {!treasury && <>
            {purchase ? <label>Data de aplicação<input type="date" readOnly value={terms.applicationDate ?? ''} /></label>
                : field('applicationDate', 'Data de aplicação', 'date')}
            {(purchase || terms.applicationId) && <>
                <label>Emissor<input required maxLength={120} readOnly={!purchase} value={terms.issuer ?? ''} onChange={e => update('issuer', e.target.value)} /></label>
                <label>Liquidez<input required maxLength={100} placeholder="Diária, Diária após 90 dias ou No vencimento" value={terms.liquidity ?? ''} onChange={e => update('liquidity', e.target.value)} /></label>
                <label>Identificador (opcional)<input maxLength={80} readOnly={!purchase} value={terms.identifier ?? ''} onChange={e => update('identifier', e.target.value || null)} /></label>
            </>}
            <label>{purchase ? 'Indexador' : 'Remuneração'}<select required value={terms.rateType ?? ''} onChange={e => update('rateType', e.target.value)}>
                <option value="">Selecione</option><option value="PRE_FIXED">Prefixado</option><option value="CDI_PERCENT">Percentual do CDI</option><option value="IPCA_PLUS">IPCA + taxa fixa</option>
            </select></label>
            <label>Convenção de juros<select required value={terms.dayCount ?? ''} onChange={e => update('dayCount', e.target.value)}>
                <option value="">Selecione</option><option value="BUSINESS_252">Dias úteis ANBIMA / 252</option><option value="ACT_365" disabled={terms.rateType === 'CDI_PERCENT'}>Dias corridos / 365</option>
            </select></label>
            {terms.rateType === 'CDI_PERCENT' ? field('cdiPercent', 'Percentual do CDI (%)', 'number') : field('annualRate', 'Taxa efetiva anual (%)', 'number')}
            {terms.rateType === 'IPCA_PLUS' && <>
                <label>Defasagem IPCA<select required value={terms.ipcaLagMonths ?? ''} onChange={e => update('ipcaLagMonths', Number(e.target.value))}>
                    <option value="">Selecione</option><option value="1">1 mês</option><option value="2">2 meses</option>
                </select></label>
                <p>Use somente contratos com IPCA mensal observado, pro rata geométrico em dias corridos e aniversário no dia da aplicação (1 a 28).</p>
            </>}
            <label className="contract-confirm"><input type="checkbox" required checked={terms.bulletPaymentConfirmed} onChange={e => update('bulletPaymentConfirmed', e.target.checked)} />Confirmo pagamento único no vencimento, sem cupons nem amortizações intermediárias.</label>
            <label className="contract-confirm"><input type="checkbox" checked={terms.brazilResidentIndividual} onChange={e => update('brazilResidentIndividual', e.target.checked)} />Confirmo pessoa física residente no Brasil para simular o líquido, sem taxas/custódia.</label>
        </>}
    </>
}
