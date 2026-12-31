import { remuneration } from '../utils/fixedIncomeLabel'
import { operationDescription } from '../utils/transactionLabel'
import { useRedemption } from './useRedemption'
import { PageHeading } from '../components/ui/PageHeading'
import { SurfaceCard } from '../components/ui/SurfaceCard'
import { useCallback, useEffect, useRef, useState } from 'react'
import axios from 'axios'

import Header from '../components/Header'
import TransactionHistory from '../components/TransactionHistory'
import './TransactionsPage.css'
import { findAllPortfolios } from '../services/portfolioService'
import InstrumentPicker from '../components/InstrumentPicker'
import { createPurchase } from '../services/instrumentService'
import type { InstrumentSelection } from '../services/instrumentService'
import { findAllBrokers } from '../services/brokerService'
import {
    createTransaction,
    deleteManualTransaction,
    reverseB3Transaction,
} from '../services/transactionService'

import type { HistoryRow } from '../services/transactionService'
import type { PortfolioResponse } from '../types/portfolio'
import type { BrokerResponse } from '../types/broker'
import type {
    TransactionType,
} from '../types/transaction'

interface ApiErrorResponse {
    status: number
    error: string
    message: string
}

function TransactionsPage() {
    const [portfolios, setPortfolios] = useState<PortfolioResponse[]>([])
    const [expanded, setExpanded] = useState<boolean | null>(null)
    const [revision, setRevision] = useState(0)
    const firstField = useRef<HTMLSelectElement>(null)
    const panelToggle = useRef<HTMLButtonElement>(null)
    const focusAfterCreate = useRef(false)
    const initializePanel = useCallback((empty: boolean) => setExpanded(previous => previous ?? empty), [])
    const [instrument, setInstrument] = useState<InstrumentSelection | null>(null)
    const [optionsVersion, setOptionsVersion] = useState(0)
    const [brokers, setBrokers] = useState<BrokerResponse[]>([])

    const [transactionPortfolioId, setTransactionPortfolioId] = useState('')
    const selectedPortfolioId = transactionPortfolioId ? Number(transactionPortfolioId) : null
    const [brokerId, setBrokerId] = useState('')
    const [transactionType, setTransactionType] =
        useState<TransactionType>('BUY')
    const [quantity, setQuantity] = useState('')
    const [unitPrice, setUnitPrice] = useState('')
    const [principal, setPrincipal] = useState('')
    const terms = instrument && 'terms' in instrument ? instrument.terms : undefined
    const fixed = !!terms?.applicationId
    const summaryTerms = instrument && 'fixedIncome' in instrument ? instrument.fixedIncome : terms
    const rate = remuneration(summaryTerms)
    const estimated = fixed ? Number(principal) : Number(quantity) * Number(unitPrice)
    // Data local do usuário (não UTC): evita consultar opções de venda sem a data.
    const [transactionDate, setTransactionDate] = useState(() => {
        const today = new Date()
        return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-')
    })

    const redemptionId = transactionType === 'SELL' && instrument && 'fixedIncome' in instrument ? instrument.assetId : undefined
    const redemption = useRedemption(selectedPortfolioId, redemptionId, transactionDate)
    const quote = redemption.preview
    const selectedBroker = redemptionId ? String(redemption.contract?.brokerId ?? '') : brokerId
    const [transactionMessage, setTransactionMessage] = useState('')
    const [purchaseMessage, setPurchaseMessage] = useState('')
    const [transactionLoading, setTransactionLoading] = useState(false)
    const [deletingId, setDeletingId] = useState<number | null>(null)

    useEffect(() => {
        async function loadInitialData() {
            try {
                const [
                    portfoliosData,
                    brokersData,
                ] = await Promise.all([
                    findAllPortfolios(),
                    findAllBrokers(),
                ])

                setPortfolios(portfoliosData)
                setBrokers(brokersData)
            } catch {
                setTransactionMessage('Não foi possível carregar carteiras e corretoras.')
            }
        }

        loadInitialData()
    }, [])

    useEffect(() => {
        if (expanded) firstField.current?.focus()
    }, [expanded])

    useEffect(() => {
        if (!transactionLoading && focusAfterCreate.current) {
            focusAfterCreate.current = false
            firstField.current?.focus()
        }
    }, [transactionLoading])

    function handlePortfolioChange(portfolioId: string) {
        redemption.reset()
        setExpanded(null)
        setInstrument(null)
        setTransactionPortfolioId(portfolioId)
        setTransactionMessage('')
        setPurchaseMessage('')
        setPrincipal('')
        setQuantity('')
        setUnitPrice('')
    }

    async function handleCreateTransaction(
        event: React.FormEvent<HTMLFormElement>,
    ) {
        event.preventDefault()

        if (!instrument) { setPurchaseMessage('Selecione um instrumento elegível.'); return }
        if (transactionLoading || (redemptionId && !redemption.ready)) return
        setPurchaseMessage('')
        setTransactionLoading(true)

        try {
            const portfolioIdNumber =
                Number(transactionPortfolioId)

            const data = {
                portfolioId: portfolioIdNumber,
                brokerId: Number(brokerId),
                quantity: fixed ? 1 : Number(quantity),
                unitPrice: fixed ? Number(principal) : Number(unitPrice),
                transactionDate,
            }
            if (redemptionId) {
                await redemption.confirm()
                redemption.reset()
            } else if (transactionType === 'BUY' && 'assetType' in instrument) {
                await createPurchase({ ...data, ...instrument })
            } else if ('assetId' in instrument) {
                await createTransaction({ ...data, assetId: instrument.assetId, type: transactionType })
            } else { throw new Error('Seleção incompatível') }
            setInstrument(null)
            setOptionsVersion(version => version + 1)

            focusAfterCreate.current = true
            setPurchaseMessage(
                redemptionId ? 'Resgate registrado com sucesso.' : 'Transação registrada com sucesso.',
            )

            setQuantity('')
            setUnitPrice('')
            setPrincipal('')

            setRevision(current => current + 1)
        } catch (error) {
            if (axios.isAxiosError<ApiErrorResponse>(error)) {
                const apiMessage =
                    error.response?.data?.message

                if (apiMessage) {
                    setPurchaseMessage(apiMessage)
                } else {
                    setPurchaseMessage(
                        'Não foi possível registrar a transação.',
                    )
                }
            } else {
                setPurchaseMessage(
                    'Não foi possível registrar a transação.',
                )
            }
        } finally {
            setTransactionLoading(false)
        }
    }

    async function handleDeleteTransaction(transaction: HistoryRow) {
        const portfolioId = selectedPortfolioId
        if (portfolioId === null || deletingId !== null || transactionLoading) return
        const confirmed = window.confirm(
            `Excluir ${operationDescription(transaction, true)}, em ${formatDate(transaction.transactionDate)}?\n\n` +
            'A exclusão é definitiva. O backend verificará vendas posteriores, proventos e importações B3 antes de autorizar.',
        )
        if (!confirmed) return
        setDeletingId(transaction.id)
        setTransactionMessage('')
        try {
            await deleteManualTransaction(transaction.id)
            setRevision(current => current + 1)
            if (transactionType === 'SELL') {
                setInstrument(null)
                setOptionsVersion(version => version + 1)
            }
            setTransactionMessage('Transação excluída com sucesso.')
        } catch (error) {
            if (axios.isAxiosError<ApiErrorResponse>(error)) {
                setTransactionMessage(error.response?.data?.message ||
                    'Exclusão não autorizada. Confira se a operação veio da B3 ou afeta saldos e proventos.')
            } else {
                setTransactionMessage('Não foi possível excluir a transação.')
            }
        } finally {
            setDeletingId(null)
        }
    }

    async function handleReverseB3(transaction: HistoryRow) {
        const portfolioId = selectedPortfolioId
        if (portfolioId === null || deletingId !== null || transactionLoading) return
        const reason = window.prompt(
            `Informe o motivo para estornar ${operationDescription(transaction, true)} em ${formatDate(transaction.transactionDate)}:\n\nO lançamento original permanecerá no histórico de auditoria.`,
            '',
        )
        if (reason === null) return
        if (reason.trim().length < 10 || reason.trim().length > 500) {
            setTransactionMessage('Informe um motivo de 10 a 500 caracteres para estornar.'); return
        }
        if (!window.confirm(`Estornar ${operationDescription(transaction)} de ${formatDate(transaction.transactionDate)}? A posição será recalculada e o histórico de auditoria será preservado.`)) return
        setDeletingId(transaction.id)
        setTransactionMessage('')
        try {
            await reverseB3Transaction(transaction.id, reason.trim())
            setRevision(current => current + 1)
            if (transactionType === 'SELL') {
                setInstrument(null)
                setOptionsVersion(version => version + 1)
            }
            setTransactionMessage('Operação B3 estornada com registro de auditoria.')
        } catch (error) {
            if (axios.isAxiosError<ApiErrorResponse>(error)) {
                setTransactionMessage(error.response?.data?.message ||
                    'Estorno recusado: verifique vendas posteriores e proventos.')
            } else {
                setTransactionMessage('Não foi possível realizar o estorno.')
            }
        } finally { setDeletingId(null) }
    }

    function formatCurrency(value: number) {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL',
        }).format(value)
    }

    function formatNumber(value: number) {
        return new Intl.NumberFormat('pt-BR', {
            maximumFractionDigits: 8,
        }).format(value)
    }

    function formatDate(date: string) {
        const [year, month, day] = date.split('-')

        return `${day}/${month}/${year}`
    }

    return (
        <>
            <Header />

            <main className="trades-page">
                <PageHeading title="Transações" description="Consulte e registre suas movimentações." actions={<>
                    <label htmlFor="transactionPortfolio">Carteira</label>
                    <select id="transactionPortfolio" aria-label="Selecione a carteira"
                        disabled={deletingId !== null || transactionLoading} value={transactionPortfolioId}
                        onChange={event => handlePortfolioChange(event.target.value)}>
                        <option value="">Selecione uma carteira</option>
                        {portfolios.map(portfolio => <option key={portfolio.id} value={portfolio.id}>{portfolio.name}</option>)}
                    </select>
                    <button ref={panelToggle} type="button" className="trade-toggle" aria-expanded={!!expanded}
                        aria-controls="trade-entry" disabled={transactionLoading || !selectedPortfolioId}
                        onClick={() => setExpanded(!expanded)}>
                        {expanded ? 'Recolher cadastro' : '+ Nova transação'}
                    </button>
                </>} />
                {!selectedPortfolioId && <p role="status">{transactionMessage || 'Selecione uma carteira para consultar ou registrar transações.'}</p>}
                <div id="trade-entry" hidden={!expanded}>
                <form className="im-transaction-layout im-transaction-form" onSubmit={handleCreateTransaction}
                    onKeyDown={event => {
                        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || transactionLoading) return
                        event.preventDefault()
                        setExpanded(false)
                        panelToggle.current?.focus()
                    }}>
                <SurfaceCard title="Nova transação" className="trade-entry-card">
                        <fieldset disabled={transactionLoading}>
                        <div>
                            <label htmlFor="transactionType">
                                Tipo
                            </label>

                            <select
                                id="transactionType" ref={firstField}
                                value={transactionType}
                                onChange={(event) => { redemption.reset(); setInstrument(null); setTransactionType(event.target.value as TransactionType) }}
                            >
                                <option value="BUY">
                                    Compra
                                </option>

                                <option value="SELL">
                                    Venda
                                </option>
                            </select>
                        </div>


                        <div>
                            <label htmlFor="transactionDate">
                                Data
                            </label>

                            <input
                                id="transactionDate"
                                type="date"
                                value={transactionDate}
                                onChange={(event) => {
                                    const date = event.target.value
                                    setTransactionDate(date)
                                    redemption.reset()
                                    if (!terms) {
                                        setInstrument(null)
                                        setOptionsVersion(version => version + 1)
                                    } else if (fixed) {
                                        setInstrument({ assetType: 'FIXED_INCOME', terms: { ...terms, applicationDate: date } })
                                    }
                                }}
                                required
                            />
                        </div>

                        <InstrumentPicker key={[transactionPortfolioId, transactionType, optionsVersion].join(':')}
                            type={transactionType} portfolioId={transactionPortfolioId} date={transactionDate}
                            onChange={value => {
                                redemption.reset()
                                if (!value) setPrincipal('')
                                setPurchaseMessage('')
                                setInstrument(value)
                            }} />


                        <div>
                            <label htmlFor="broker">
                                Corretora
                            </label>

                            <select
                                id="broker"
                                value={selectedBroker}
                                disabled={!!redemptionId}
                                onChange={(event) =>
                                    setBrokerId(
                                        event.target.value,
                                    )
                                }
                                required
                            >
                                <option value="">
                                    Selecione uma corretora
                                </option>

                                {brokers.map((broker) => (
                                    <option
                                        key={broker.id}
                                        value={broker.id}
                                    >
                                        {broker.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {redemptionId ? <div className="redemption-controls">
                            <label htmlFor="redemption-kind">Tipo de resgate</label>
                            <select id="redemption-kind" value={redemption.total ? 'total' : 'partial'}
                                onChange={event => { setPurchaseMessage(''); redemption.setTotal(event.target.value === 'total') }}>
                                <option value="total">Total</option>
                                <option value="partial">Parcial</option>
                            </select>
                            {redemption.contract && <p>Saldo bruto na data <strong>{formatCurrency(redemption.contract.balance)}</strong></p>}
                            {!redemption.total && <>
                                <label htmlFor="redemption-amount">Valor bruto do resgate (R$)</label>
                                <input id="redemption-amount" required type="number" inputMode="decimal" min="0.01" step="0.01"
                                    value={redemption.amount} onChange={event => { setPurchaseMessage(''); redemption.setAmount(event.target.value) }} />
                                {!redemption.valid && <p>Informe um valor positivo com até duas casas decimais.</p>}
                            </>}
                            {(redemption.resident || (quote && !quote.taxes && !quote.restriction)) &&
                                <label className="contract-confirm"><input type="checkbox" checked={redemption.resident}
                                    onChange={event => redemption.setResident(event.target.checked)} />
                                    Confirmo que sou pessoa física residente no Brasil para estimar os impostos deste resgate.
                                </label>}
                            {redemption.loading && <p role="status">Calculando resgate…</p>}
                            {quote?.restriction && <p role="alert">{quote.restriction}</p>}
                            {redemption.error && <><p role="alert">{redemption.error}</p>
                                <button className="trade-secondary" type="button" onClick={redemption.refresh}>Atualizar prévia</button></>}
                        </div> : fixed ? <div>
                            <label htmlFor="principal">Valor aplicado (R$)</label>
                            <input id="principal" type="number" min="0.01" step="0.01" required
                                value={principal} onChange={event => setPrincipal(event.target.value)} />
                        </div> : <>
                        <div>
                            <label htmlFor="quantity">
                                Quantidade
                            </label>

                            <input
                                id="quantity"
                                type="number"
                                min="0"
                                step="any"
                                value={quantity}
                                onChange={(event) =>
                                    setQuantity(
                                        event.target.value,
                                    )
                                }
                                required
                            />
                        </div>

                        <div>
                            <label htmlFor="unitPrice">
                                Preço unitário
                            </label>

                            <input
                                id="unitPrice"
                                type="number"
                                min="0"
                                step="0.00000001"
                                value={unitPrice}
                                onChange={(event) =>
                                    setUnitPrice(
                                        event.target.value,
                                    )
                                }
                                required
                            />
                        </div>
                        </>}
                        </fieldset>
                </SurfaceCard>
                <SurfaceCard title="Resumo da operação" className="im-operation-summary">
                    <dl>
                        <div><dt>Carteira</dt><dd>{portfolios.find(p => String(p.id) === transactionPortfolioId)?.name ?? 'Não selecionada'}</dd></div>
                        <div><dt>Tipo</dt><dd>{redemptionId ? 'Resgate' : transactionType === 'BUY' ? 'Compra' : 'Venda'}</dd></div>
                        <div><dt>Data</dt><dd>{transactionDate ? formatDate(transactionDate) : 'Não informada'}</dd></div>
                        <div><dt>Ativo</dt><dd>{summaryTerms?.instrument.replaceAll('_', ' ') || (instrument && 'ticker' in instrument ? instrument.ticker : instrument && 'assetId' in instrument ? 'Ativo selecionado' : 'Não selecionado')}</dd></div>
                        <div><dt>Corretora</dt><dd>{brokers.find(b => String(b.id) === selectedBroker)?.name ?? 'Não selecionada'}</dd></div>
                        {redemption.contract && <div><dt>Aplicação</dt><dd>{formatDate(redemption.contract.applicationDate)}</dd></div>}
                        {summaryTerms?.issuer && <div><dt>Emissor</dt><dd>{summaryTerms.issuer}</dd></div>}
                        {rate && <div><dt>Remuneração</dt><dd>{rate}</dd></div>}
                        {summaryTerms?.liquidity && <div><dt>Liquidez</dt><dd>{summaryTerms.liquidity}</dd></div>}
                        {summaryTerms?.maturityDate && <div><dt>Vencimento</dt><dd>{formatDate(summaryTerms.maturityDate)}</dd></div>}
                        {summaryTerms?.identifier && <div><dt>Identificador</dt><dd>{summaryTerms.identifier}</dd></div>}
                        {!fixed && !redemptionId && <>
                        <div><dt>Quantidade</dt><dd>{quantity && Number(quantity) > 0 ? formatNumber(Number(quantity)) : '—'}</dd></div>
                        <div><dt>Preço unitário</dt><dd>{unitPrice && Number(unitPrice) > 0 ? formatCurrency(Number(unitPrice)) : '—'}</dd></div>
                        </>}
                        {redemptionId ? <>
                            <div><dt>Saldo bruto atualizado</dt><dd>{redemption.contract ? formatCurrency(redemption.contract.balance) : '—'}</dd></div>
                            <div><dt>Valor bruto do resgate</dt><dd>{quote?.gross != null ? formatCurrency(quote.gross) : '—'}</dd></div>
                            <div><dt>Custo proporcional</dt><dd>{quote?.cost != null ? formatCurrency(quote.cost) : '—'}</dd></div>
                            <div><dt>Rendimento bruto</dt><dd>{quote?.earnings != null ? formatCurrency(quote.earnings) : '—'}</dd></div>
                            <div><dt>IOF</dt><dd>{quote?.taxes ? formatCurrency(quote.taxes.iof) : '—'}</dd></div>
                            <div><dt>IR</dt><dd>{quote?.taxes ? formatCurrency(quote.taxes.ir) : '—'}</dd></div>
                            <div className="im-estimate"><dt>Líquido estimado</dt><dd>{quote?.taxes ? formatCurrency(quote.taxes.net) : '—'}</dd></div>
                            <div><dt>Saldo remanescente</dt><dd>{quote?.remaining != null ? formatCurrency(quote.remaining) : '—'}</dd></div>
                        </> : <div className="im-estimate"><dt>{fixed ? 'Valor aplicado' : 'Total estimado'}</dt><dd>{estimated > 0 && Number.isFinite(estimated) ? formatCurrency(estimated) : '—'}</dd></div>}
                    </dl>
                    <p>{redemptionId ? 'Estimativa contratual para pessoa física residente, sem taxas de custódia. Confira com o extrato. O resultado e a rentabilidade usam o valor bruto.' :
                        fixed ? 'O valor aplicado corresponde a uma unidade do contrato. O saldo pode ser fracionado no resgate.' :
                        'Estimativa simples: quantidade × preço unitário. Não inclui taxas, custos adicionais ou validação do servidor.'}</p>
                </SurfaceCard>
                <div className="trade-submit">
                        {purchaseMessage && <p role="status">{purchaseMessage}</p>}
                        <button
                            type="submit"
                            disabled={
                                transactionLoading ||
                                !transactionPortfolioId || !instrument ||
                                (!!redemptionId && !redemption.ready) ||
                                ('document' in instrument && !instrument.document?.confirmed)
                            }
                        >
                            {transactionLoading
                                ? 'Registrando...'
                                : redemptionId ? 'Confirmar resgate' : 'Registrar transação'}
                        </button>

                </div>
                </form>
                </div>
                {selectedPortfolioId !== null && <TransactionHistory key={selectedPortfolioId}
                    portfolioId={selectedPortfolioId} brokers={brokers} revision={revision}
                    portfolioName={portfolios.find(p => p.id === selectedPortfolioId)?.name ?? 'carteira'}
                    busy={transactionLoading || deletingId !== null} deletingId={deletingId}
                    onInitialLoad={initializePanel} message={transactionMessage}
                    onDelete={handleDeleteTransaction} onReverse={handleReverseB3} />}
            </main>
        </>
    )
}

export default TransactionsPage
