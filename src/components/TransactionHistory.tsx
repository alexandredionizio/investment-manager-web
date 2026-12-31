import { useEffect, useRef, useState } from 'react'
import { exportTransactionHistory, findB3Reversals, findTransactionHistory } from '../services/transactionService'
import type { B3Reversal, HistoryFilters, HistoryPage, HistoryRow } from '../services/transactionService'
import type { BrokerResponse } from '../types/broker'
import { csvExportFilename, downloadCsv } from '../utils/csvExport'
import { FixedIncomeName } from './FixedIncomeName'
import { isFixedIncomeContract } from '../utils/fixedIncomeLabel'
import { historyDecimal, operationDescription, operationLabel } from '../utils/transactionLabel'

const empty: HistoryFilters = { search: '', type: '', brokerId: '', from: '', to: '' }
const columns = ['Data', 'Ativo', 'Tipo', 'Corretora', 'Quantidade', 'Preço unitário', 'Valor total']

function date(value: string) {
    return value.split('-').reverse().join('/')
}

function exportCells(row: HistoryRow) {
    return [date(row.transactionDate), row.assetTicker, row.type === 'BUY' ? 'Compra' : 'Venda',
        row.brokerName ?? '—', historyDecimal(row.quantity), historyDecimal(row.unitPrice, 2), historyDecimal(row.total, 2)]
}

interface Props {
    portfolioId: number
    portfolioName: string
    brokers: BrokerResponse[]
    revision: number
    busy: boolean
    deletingId: number | null
    message: string
    onInitialLoad: (empty: boolean) => void
    onDelete: (row: HistoryRow) => void
    onReverse: (row: HistoryRow) => void
}

export default function TransactionHistory({ portfolioId, portfolioName, brokers, revision, busy,
    deletingId, message, onInitialLoad, onDelete, onReverse }: Props) {
    const [filters, setFilters] = useState(empty)
    const [size, setSize] = useState(20)
    const [page, setPage] = useState(1)
    const [data, setData] = useState<HistoryPage | null>(null)
    const [error, setError] = useState(false)
    const [retry, setRetry] = useState(0)
    const [audit, setAudit] = useState<B3Reversal[]>([])
    const [auditError, setAuditError] = useState(false)
    const [exporting, setExporting] = useState(false)
    const [exportError, setExportError] = useState(false)
    const exportRequest = useRef<AbortController | null>(null)
    const searchField = useRef<HTMLInputElement>(null)
    const actionResult = useRef<HTMLParagraphElement>(null)
    const initial = useRef(true)
    const invalidRange = !!(filters.from && filters.to && filters.from > filters.to)
    const filtered = Object.values(filters).some(Boolean)
    const [resultKey, setResultKey] = useState('')
    const key = JSON.stringify([portfolioId, filters, page, size, revision, retry])
    const ready = resultKey === key
    const loading = !invalidRange && !ready

    useEffect(() => {
        let live = true
        findB3Reversals(portfolioId).then(rows => {
            if (live) { setAudit(rows); setAuditError(false) }
        }).catch(() => { if (live) setAuditError(true) })
        return () => { live = false }
    }, [portfolioId, revision, retry])

    useEffect(() => {
        if (invalidRange) return
        const request = new AbortController()
        async function load() {
            try {
                const result = await findTransactionHistory(portfolioId, filters, page, size, request.signal)
                if (request.signal.aborted) return
                setData(result)
                setError(false)
                if (initial.current) {
                    initial.current = false
                    if (!filtered) onInitialLoad(result.total === 0)
                }
            } catch {
                if (!request.signal.aborted) setError(true)
            } finally {
                if (!request.signal.aborted) setResultKey(key)
            }
        }
        const timer = setTimeout(load, filters.search ? 250 : 0)
        return () => { clearTimeout(timer); request.abort() }
    }, [portfolioId, filters, page, size, key, invalidRange, filtered, onInitialLoad])

    useEffect(() => () => exportRequest.current?.abort(), [])

    useEffect(() => {
        if (message && document.activeElement === document.body) actionResult.current?.focus()
    }, [message])

    function change(next: Partial<HistoryFilters>) {
        setPage(1)
        setFilters({ ...filters, ...next })
        setExportError(false)
    }
    async function exportAll() {
        const request = new AbortController()
        exportRequest.current = request
        setExporting(true)
        setExportError(false)
        try {
            const rows = await exportTransactionHistory(portfolioId, filters, request.signal)
            if (!request.signal.aborted) downloadCsv(csvExportFilename('transacoes', portfolioName), columns, rows.map(exportCells))
        } catch {
            if (!request.signal.aborted) setExportError(true)
        } finally {
            if (!request.signal.aborted) setExporting(false)
        }
    }

    const current = data?.page ?? 1
    const total = data?.total ?? 0
    const last = Math.max(1, Math.ceil(total / size))
    const start = total ? (current - 1) * size + 1 : 0
    const end = Math.min(current * size, total)
    const number = (value: number) => value.toLocaleString('pt-BR')
    function pageButton(label: string, symbol: string, target: number) {
        const unavailable = target < 1 || target > last || target === current
        return <button type="button" aria-label={label} aria-disabled={loading || unavailable}
            tabIndex={unavailable ? -1 : 0}
            onClick={() => { if (!loading && !unavailable) setPage(target) }}>{symbol}</button>
    }

    return <section className="trade-history" aria-labelledby="history-heading">
        <div className="trade-heading">
            <h2 id="history-heading">Histórico de transações</h2>
            <button type="button" className="trade-secondary" onClick={exportAll}
                disabled={!ready || error || !total || exporting || busy}>
                {exporting ? 'Exportando…' : 'Exportar transações (CSV)'}
            </button>
        </div>
        <div className="trade-filters" role="search" aria-label="Filtrar transações">
            <label>Ativo<input ref={searchField} type="search" placeholder="Ticker, nome, emissor ou ID" maxLength={120} value={filters.search}
                onChange={event => change({ search: event.target.value })} /></label>
            <label>Tipo de operação<select value={filters.type}
                onChange={event => change({ type: event.target.value as HistoryFilters['type'] })}>
                <option value="">Todos</option><option value="BUY">Compra / Aplicação</option><option value="SELL">Venda / Resgate</option>
            </select></label>
            <label>Corretora do histórico<select value={filters.brokerId} onChange={event => change({ brokerId: event.target.value })}>
                <option value="">Todas</option>{brokers.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></label>
            <label>De<input type="date" value={filters.from} onChange={event => change({ from: event.target.value })} /></label>
            <label>Até<input type="date" value={filters.to} onChange={event => change({ to: event.target.value })} /></label>
            <button type="button" className="trade-clear" onClick={() => { change(empty); searchField.current?.focus() }} disabled={!filtered}>Limpar filtros</button>
        </div>
        {message && <p role="status" tabIndex={-1} ref={actionResult}>{message}</p>}
        {exportError && <p role="alert">Não foi possível exportar o histórico. Tente novamente.</p>}
        {invalidRange ? <p role="alert">A data inicial deve ser anterior ou igual à data final.</p>
            : error && !loading ? <p role="alert">Não foi possível consultar o histórico. <button type="button" onClick={() => setRetry(retry + 1)}>Tentar novamente</button></p>
            : <>
                <div className="trade-pagination">
                    <span role="status">{loading ? 'Carregando histórico…' : `${number(start)}–${number(end)} de ${number(total)} registros`}</span>
                    <label>Por página<select value={size} onChange={event => { setSize(Number(event.target.value)); setPage(1) }}>
                        {[10, 20, 50, 100].map(n => <option key={n}>{n}</option>)}
                    </select></label>
                    <nav aria-label="Paginação do histórico">
                        {pageButton('Primeira página', '«', 1)}
                        {pageButton('Página anterior', '‹', current - 1)}
                        <span>{current} de {last}</span>
                        {pageButton('Próxima página', '›', current + 1)}
                        {pageButton('Última página', '»', last)}
                    </nav>
                </div>
                {loading ? null : !total ? <p>{filtered ? 'Nenhuma transação para estes filtros.' : 'Nenhuma transação encontrada.'}</p>
                    : <div className="table-container" role="region" tabIndex={0} aria-label="Transações da carteira">
                        <table className="transactions-table">
                            <thead><tr>{[...columns, 'Ações'].map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
                            <tbody>{data?.items.map(row => {
                                const day = date(row.transactionDate)
                                const contract = isFixedIncomeContract(row.fixedIncome)
                                const action = row.imported ? 'Estornar' : 'Excluir'
                                return <tr key={row.id}>
                                    <td>{day}</td><td className="ticker" title={row.assetName}>
                                        <FixedIncomeName ticker={row.assetTicker} info={row.fixedIncome} />
                                    </td>
                                    <td><span className={'transaction-type ' + row.type.toLowerCase()}>{operationLabel(row)}</span></td>
                                    <td>{row.brokerName ?? '—'}</td>
                                    <td>{contract ? '—' : historyDecimal(row.quantity)}</td>
                                    <td>{contract ? '—' : 'R$ ' + historyDecimal(row.unitPrice, 2)}</td>
                                    <td>R$ {historyDecimal(row.total, 2)}</td>
                                    <td><button type="button" disabled={busy}
                                        aria-label={action + ' ' + operationDescription(row) + ' de ' + day}
                                        onClick={() => row.imported ? onReverse(row) : onDelete(row)}>
                                        {deletingId === row.id ? 'Aguarde…' : row.imported ? 'Estornar B3' : 'Excluir'}
                                    </button></td>
                                </tr>
                            })}</tbody>
                        </table>
                    </div>}
            </>}
        {auditError ? <p role="alert">Não foi possível carregar a auditoria B3. <button onClick={() => setRetry(retry + 1)}>Recarregar auditoria</button></p>
            : audit.length > 0 && <details><summary>Auditoria de estornos B3 ({audit.length})</summary>
                <p>Operações estornadas não entram nos saldos, mas permanecem vinculadas ao lote e à linha originais.</p>
                <ul>{audit.map(r => <li key={r.transactionId}>Operação da importação B3, linha {r.excelRow} — {r.reason}</li>)}</ul>
            </details>}
    </section>
}
