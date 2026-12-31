import { useEffect, useState } from 'react'
import axios from 'axios'
import { userFacingApiMessage } from '../utils/userFacingApiMessage'
import { findAllAssets } from '../services/assetService'
import { searchInstruments, findSaleOptions } from '../services/instrumentService'
import type { InstrumentCandidate, InstrumentSelection, PurchaseSelection, SaleOption } from '../services/instrumentService'
import ContractFields from './ContractFields'
import { FixedIncomeName } from './FixedIncomeName'
import { instrumentName } from '../utils/fixedIncomeLabel'
import { empty } from '../types/valuationTerms'
import type { AssetType, AssetResponse } from '../types/asset'
import type { TransactionType } from '../types/transaction'

function message(error: unknown) {
    return axios.isAxiosError(error) && typeof error.response?.data?.message === 'string'
        ? userFacingApiMessage(error.response.data.message, 'Não foi possível consultar os instrumentos. Tente novamente.')
        : 'Não foi possível consultar os instrumentos. Tente novamente.'
}
interface Props { type: TransactionType; portfolioId: string; date: string; onChange: (value: InstrumentSelection | null) => void }
export default function InstrumentPicker({ type, portfolioId, date, onChange }: Props) {
    const [mode, setMode] = useState<AssetType>('STOCK')
    const [manual, setManual] = useState(false)
    const [offline, setOffline] = useState(false)
    const [purchase, setPurchase] = useState<PurchaseSelection | null>(null)
    const b3 = mode === 'STOCK' || mode === 'FII' || mode === 'ETF'
    const contract = mode === 'FIXED_INCOME' || mode === 'TREASURE'
    function select(value: PurchaseSelection) {
        setPurchase(value)
        onChange(value)
    }
    const [query, setQuery] = useState('')
    const [page, setPage] = useState(1)
    const [items, setItems] = useState<InstrumentCandidate[]>([])
    const [next, setNext] = useState(false)
    const [active, setActive] = useState(-1)
    const [chosen, setChosen] = useState('')
    const [sales, setSales] = useState<SaleOption[]>([])
    const [others, setOthers] = useState<AssetResponse[]>([])
    const [loading, setLoading] = useState(type === 'SELL' && Boolean(portfolioId && date))
    const [error, setError] = useState('')
    const [retry, setRetry] = useState(0)
    useEffect(() => {
        const abort = new AbortController()
        let current = true
        if (type !== 'BUY' || !b3 || manual || chosen || query.trim().length < 2) return
        const timer = setTimeout(async () => {
            setLoading(true)
            try {
                const result = await searchInstruments(query.trim(), page, abort.signal)
                if (current) { setOffline(!!result.catalogUnavailable); setItems(result.items.filter(item => item.type === mode)); setNext(result.hasNextPage); setActive(-1) }
            } catch (failure) { if (current) setError(message(failure)) }
            finally { if (current) setLoading(false) }
        }, 300)
        return () => { current = false; clearTimeout(timer); abort.abort() }
    }, [query, page, type, mode, b3, manual, retry, chosen])
    useEffect(() => {
        let current = true
        const abort = new AbortController()
        if (type === 'SELL' && portfolioId && date) {
            findSaleOptions(Number(portfolioId), date, abort.signal)
                .then(result => { if (current) setSales(result) })
                .catch(failure => { if (current) setError(message(failure)) })
                .finally(() => { if (current) setLoading(false) })
        } else if (type === 'BUY' && contract && !purchase?.terms) {
            findAllAssets().then(result => { if (current) setOthers(result.filter(asset =>
                asset.type === mode && asset.exchange !== 'APLICACAO')) })
                .catch(failure => { if (current) setError(message(failure)) })
                .finally(() => { if (current) setLoading(false) })
        }
        return () => { current = false; abort.abort() }
    }, [type, portfolioId, date, mode, contract, retry, purchase?.terms])
    function clear() {
        setChosen(''); setPurchase(null); onChange(null); setError(''); setLoading(false)
        setItems([]); setNext(false); setActive(-1); setOffline(false)
    }
    function startContract(assetType: AssetType) {
        select({ assetType, terms: assetType === 'FIXED_INCOME'
            ? { ...empty, applicationDate: date, applicationId: crypto.randomUUID() } : { ...empty } })
    }
    function changeMode(assetType: AssetType) {
        clear(); setManual(false); setMode(assetType); setQuery(''); setPage(1); setOthers([])
        if (assetType === 'FIXED_INCOME' || assetType === 'TREASURE') startContract(assetType)
    }
    function choose(item: InstrumentCandidate) {
        if (item.requiresReview) return

        setChosen(item.ticker)
        setLoading(false)
        setQuery(item.ticker)
        setItems([])
        setNext(false)
        setActive(-1)
        select({ assetType: item.type, ticker: item.ticker,
            ...(item.assetId ? { expectedAssetId: item.assetId } : {}),
            ...(item.localOnly ? { document: { name: item.name, confirmed: false } } : {}) })

    }
    const selectedSale = sales.find(item => String(item.assetId) === chosen)
    const document = purchase?.document
    return <div className="im-instrument">
        {type === 'BUY' && <>
            <label htmlFor="instrument-market">Classe da compra</label>
            <select id="instrument-market" value={mode} onChange={event => changeMode(event.target.value as AssetType)}>
                <option value="STOCK">Ações</option><option value="FII">FIIs</option><option value="ETF">ETFs</option>
                <option value="CRYPTO">Criptomoedas</option><option value="FIXED_INCOME">Renda fixa</option>
                <option value="TREASURE">Tesouro Direto</option>
            </select>
            {b3 && <button type="button" className="instrument-switch" onClick={() => {
                clear(); setManual(!manual); setPage(1)
                if (!manual) select({ assetType: mode, ticker: /^[a-z][a-z0-9]{3}[0-9]{1,2}$/i.test(query.trim()) ? query.trim().toUpperCase() : '',
                    document: { name: '', confirmed: false } })
                else setQuery('')
            }}>{manual ? 'Pesquisar ativo' : 'Cadastrar ativo manualmente'}</button>}
            {contract && <button type="button" className="instrument-switch" onClick={() => {
                clear()
                if (purchase?.terms) setLoading(true)
                else startContract(mode)
            }}>{purchase?.terms ? 'Usar ativo já cadastrado' : 'Cadastrar novo investimento'}</button>}
        </>}
        {type === 'BUY' && b3 && !manual && <>
            <label htmlFor="instrument-query">Buscar ativo por ticker ou nome</label>
            <input id="instrument-query" role="combobox" aria-autocomplete="list" aria-expanded={items.length > 0}
                aria-controls="instrument-results" aria-activedescendant={active >= 0 ? 'instrument-option-' + active : undefined}
                autoComplete="off" maxLength={80} value={query}
                onChange={event => { clear(); setLoading(event.target.value.trim().length >= 2); setQuery(event.target.value); setPage(1) }}
                onKeyDown={event => {
                    if (event.key === 'ArrowDown' && items.length) { event.preventDefault(); setActive(index => (index + 1) % items.length) }
                    if (event.key === 'ArrowUp' && items.length) { event.preventDefault(); setActive(index => index <= 0 ? items.length - 1 : index - 1) }
                    if (event.key === 'Enter') { event.preventDefault(); if (active >= 0 && items[active]) choose(items[active]) }
                    if (event.key === 'Escape' && query) { event.preventDefault(); clear(); setQuery(''); setPage(1) }
                }} />
            {offline && <p className="instrument-notice" role="status">Catálogo externo indisponível. Pesquise um ativo local ou cadastre manualmente.</p>}
            {!chosen && items.length > 0 && (
                <ul id="instrument-results" role="listbox" aria-label="Resultados de instrumentos">
                {items.map((item, index) => <li key={item.ticker} id={'instrument-option-' + index} role="option"
                    aria-selected={chosen === item.ticker} aria-disabled={item.requiresReview}>
                    <button type="button" disabled={item.requiresReview} onClick={() => choose(item)}>
                        {item.ticker} — {item.name} ({item.type === 'STOCK' ? 'Ação' : item.type}) — {item.requiresReview ? 'Revisão necessária' : item.localOnly ? 'Cadastro local' : item.assetId ? 'Já reconhecido' : 'Catálogo B3'}
                    </button>
                </li>)}
            </ul>)}
            {chosen && <p role="status">Selecionado: {chosen}</p>}
            {!chosen && !loading && !error && query.trim().length >= 2 && !items.length && <p role="status">Nenhum instrumento elegível nesta página.</p>}
            {query.trim().length < 2 && <p>Digite pelo menos 2 caracteres. O cadastro só ocorre ao registrar a compra.</p>}
            {!chosen && page > 1 && <button type="button" disabled={loading} onClick={() => { clear(); setPage(page - 1) }}>Página anterior</button>}
            {!chosen && next && <button type="button" disabled={loading} onClick={() => { clear(); setPage(page + 1) }}>Próxima página</button>}
        </>}
        {type === 'BUY' && purchase && document && <div className="instrument-fields">
            {manual && <>
                <label>Ticker B3<input required maxLength={6} autoComplete="off" placeholder="WEGE3" pattern="[A-Z][A-Z0-9]{3}[0-9]{1,2}"
                    value={purchase.ticker} onChange={e => select({ ...purchase, ticker: e.target.value.trim().toUpperCase(), document: { ...document, confirmed: false } })} /></label>
                <label>Nome do ativo<input required maxLength={120} value={document.name}
                    onChange={e => select({ ...purchase, document: { ...document, name: e.target.value, confirmed: false } })} /></label>
                <label>ISIN (opcional)<input maxLength={12} pattern="[A-Z]{2}[A-Z0-9]{9}[0-9]" value={document.isin ?? ''}
                    onChange={e => select({ ...purchase, document: { ...document, isin: e.target.value.trim().toUpperCase(), confirmed: false } })} /></label>
            </>}
            <label className="contract-confirm"><input type="checkbox" required checked={document.confirmed}
                onChange={e => select({ ...purchase, document: { ...document, confirmed: e.target.checked } })} />
                Confirmo na nota de negociação a identidade, a classe e a negociação deste ativo na B3 em reais na data informada.</label>
        </div>}
        {type === 'BUY' && mode === 'CRYPTO' && <label>Criptomoeda
            <select required value={purchase?.ticker ?? ''} onChange={e => e.target.value ? select({ assetType: mode, ticker: e.target.value }) : clear()}>
                <option value="">Selecione a moeda</option>
                <option value="BTC">BTC — Bitcoin</option><option value="ETH">ETH — Ethereum</option>
            </select>
        </label>}
        {type === 'BUY' && contract && purchase?.terms && <>
            <p>{mode === 'FIXED_INCOME' ? 'Cada aplicação tem contrato próprio. A data da compra é a data de aplicação.' : 'Informe o título e o vencimento do comprovante de compra.'}</p>
            <div className="instrument-fields">
                <ContractFields terms={mode === 'FIXED_INCOME' ? { ...purchase.terms, applicationDate: date } : purchase.terms}
                    treasury={mode === 'TREASURE'} purchase
                    onChange={terms => select({ assetType: mode, terms })} />
            </div>
        </>}
        {(type === 'SELL' || (contract && !purchase?.terms)) && <>
            <label htmlFor="instrument-select">{type === 'SELL' ? 'Posição para venda' : 'Ativo reconhecido'}</label>
            <select id="instrument-select" value={chosen} required disabled={loading || !!error}
                onChange={event => {
                    const value = event.target.value
                    setChosen(value)
                    const assetId = Number(value)
                    const sale = sales.find(item => item.assetId === assetId)
                    onChange(value ? { assetId, ...(sale?.type === 'FIXED_INCOME' ? { fixedIncome: sale.fixedIncome ?? null } : {}) } : null)
                }}>
                <option value="">Selecione um ativo</option>
                {type === 'SELL' ? sales.map(item => <option key={item.assetId} value={item.assetId}>
                    {item.fixedIncome ? instrumentName({ assetTicker: item.ticker, fixedIncome: item.fixedIncome })
                        : item.ticker + ' — ' + item.name}{item.type !== 'FIXED_INCOME' && ' — saldo na data: ' + item.quantityAtDate}
                </option>) : others.map(item => <option key={item.id} value={item.id}>{item.ticker} — {item.name}</option>)}
            </select>
            {type === 'SELL' ? <>
                {selectedSale?.fixedIncome && <div className="sale-contract" role="status">
                    <FixedIncomeName ticker={selectedSale.ticker} info={selectedSale.fixedIncome} />
                </div>}
                {(!portfolioId || !date) && <p>Escolha a carteira e a data para consultar posições.</p>}
                {portfolioId && date && !loading && !error && !sales.length && <p>Nenhuma posição com saldo na data.</p>}
                {selectedSale && selectedSale.type !== 'FIXED_INCOME' && <p>Limite pela trajetória das transações: {selectedSale.chronologicalLimit}. O servidor também revalida concorrência e proventos ao confirmar.</p>}
            </> : <p>Para uma aplicação distinta, use Cadastrar novo investimento.</p>}
        </>}
        {loading && <p role="status">Consultando instrumentos...</p>}
        {error && <div role="alert">{error} <button type="button" onClick={() => { clear(); setLoading(true); setRetry(retry + 1) }}>Tentar novamente</button></div>}
    </div>
}
