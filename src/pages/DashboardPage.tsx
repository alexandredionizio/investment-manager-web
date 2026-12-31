import { PageHeading } from '../components/ui/PageHeading'
import './dashboard-panels-grid.css'
import { PartialReturn } from '../components/PartialReturn'
import { dashboardFresh, onDashboardChange } from '../services/dashboardCache'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortfolio, renamePortfolio, deletePortfolio } from '../services/portfolioService'
import { getSelectedPortfolioId, saveSelectedPortfolioId, clearSelectedPortfolioId } from '../services/selectedPortfolio'

import {
    CartesianGrid,
    Line,
    LineChart,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts'

import Header from '../components/Header'
import { AssetClassFilter } from '../components/AssetClassFilter'
import { instrumentName } from '../utils/fixedIncomeLabel'
import { DashboardIssuesSummary } from '../components/DashboardIssuesSummary'
import { MarketTicker } from '../components/MarketTicker'
import { IndicativeComparison } from '../components/IndicativeComparison'
import { summarizeValuations, benchmarkAvailability, separateIndicative } from '../services/valuation'

import {
    findDashboardExpected, findDashboardPortfolios, findDashboardHistory as findPortfolioHistory,
    findDashboardComparison as findBenchmarkComparison, loadDashboardData,
    dashboardErrorMessage, dashboardSectionKeys,
} from '../services/dashboardService'
import type { DashboardData, DashboardIssues } from '../services/dashboardService'

import type { PortfolioResponse } from '../types/portfolio'
import type { PositionMarketResponse } from '../types/position'
import type { IncomeResponse } from '../types/income'
import type { ExpectedIncomeRecord } from '../services/expectedIncomeQueryService'
import type { RealizedResultResponse } from '../types/realizedResult'
import type {
    PortfolioHistoryPeriod,
    PortfolioHistoryResponse,
} from '../types/portfolioHistory'
import type { PortfolioReturnResponse } from '../types/portfolioReturn'
import type { BenchmarkComparisonPointResponse } from '../types/benchmarkComparison'
import { chartDataInRange, dateAxisTicks, dateLabel, fullDateLabel, observedAxisRange, isPartialCoverage, selectedDateRange } from '../utils/chartDateRange'

const historyPeriods: {
    value: PortfolioHistoryPeriod
    label: string
}[] = [
    { value: 'ONE_MONTH', label: '1M' },
    { value: 'THREE_MONTHS', label: '3M' },
    { value: 'SIX_MONTHS', label: '6M' },
    { value: 'ONE_YEAR', label: '1A' },
    { value: 'TWO_YEARS', label: '2A' },
    { value: 'FIVE_YEARS', label: '5A' },
    { value: 'TEN_YEARS', label: '10A' },
    { value: 'ALL', label: 'Tudo' },
    { value: 'CUSTOM', label: 'Personalizado' },
]

const monthLabels = [
    'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
    'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
]


function DashboardPage() {

    const [portfolios, setPortfolios] =
        useState<PortfolioResponse[]>([])

    const [selectedPortfolioId, setSelectedPortfolioId] =
        useState<number | null>(null)

    const [accountingCost, setAccountingCost] = useState<number | null>(null)
    const [positions, setPositions] =
        useState<PositionMarketResponse[]>([])

    const [incomes, setIncomes] =
        useState<IncomeResponse[]>([])

    const [expectedIncomes, setExpectedIncomes] = useState<ExpectedIncomeRecord[]>([])
    const [expectedStatus, setExpectedStatus] = useState<'loading' | 'ready' | 'error'>('loading')

    const [realizedResults, setRealizedResults] =
        useState<RealizedResultResponse[]>([])

    const [portfolioHistory, setPortfolioHistory] =
        useState<PortfolioHistoryResponse | null>(null)

    const [benchmarkComparison, setBenchmarkComparison] =
        useState<BenchmarkComparisonPointResponse[]>([])

    const [totalPortfolioReturns, setTotalPortfolioReturns] =
        useState<PortfolioReturnResponse | null>(null)

    const [lastTwelveMonthsReturns, setLastTwelveMonthsReturns] =
        useState<PortfolioReturnResponse | null>(null)

    const [lastMonthReturns, setLastMonthReturns] =
        useState<PortfolioReturnResponse | null>(null)

    const [historyPeriod, setHistoryPeriod] =
        useState<PortfolioHistoryPeriod>('ONE_MONTH')

    const [returnPeriod, setReturnPeriod] =
        useState<PortfolioHistoryPeriod>('ONE_MONTH')

    const [customStartDate, setCustomStartDate] =
        useState('')

    const [customEndDate, setCustomEndDate] =
        useState('')

    const [returnCustomStartDate, setReturnCustomStartDate] =
        useState('')

    const [returnCustomEndDate, setReturnCustomEndDate] =
        useState('')

    const [loading, setLoading] =
        useState(true)

    const [historyLoading, setHistoryLoading] =
        useState(false)

    const [returnLoading, setReturnLoading] =
        useState(false)

    const [error, setError] =
        useState('')

    const [issues, setIssues] = useState<DashboardIssues>({})
    const [emptyPortfolio, setEmptyPortfolio] = useState<boolean | null>(null)
    const [dashboardReady, setDashboardReady] = useState(false)
    const [pendingSections, setPendingSections] = useState<Partial<Record<keyof DashboardData, boolean>>>({})
    const loadVersion = useRef(0)
    const lastRefresh = useRef(0)
    const appliedHistory = useRef<Parameters<typeof loadDashboardData>[1]>({ period: 'ONE_MONTH' })
    const appliedComparison = useRef<Parameters<typeof loadDashboardData>[2]>({ period: 'ONE_MONTH' })
    const [refreshIssue, setRefreshIssue] = useState(false)
    const comparisonRequestVersion = useRef(0)
    const historyRequestVersion = useRef(0)
    const [portfolioAction, setPortfolioAction] = useState<'create' | 'rename' | null>(null)
    const [portfolioMenuOpen, setPortfolioMenuOpen] = useState(false)
    const [portfolioActionsOpen, setPortfolioActionsOpen] = useState(false)
    const [renameTargetId, setRenameTargetId] = useState<number | null>(null)
    const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null)
    const [deleteConfirmation, setDeleteConfirmation] = useState('')
    const [portfolioName, setPortfolioName] = useState('')
    const [portfolioDescription, setPortfolioDescription] = useState('')
    const [portfolioSaving, setPortfolioSaving] = useState(false)
    const [portfolioActionError, setPortfolioActionError] = useState('')
    const [portfolioNotice, setPortfolioNotice] = useState('')


    async function loadPortfolio(portfolioId: number,
        historySelection: Parameters<typeof loadDashboardData>[1],
        returnSelection: Parameters<typeof loadDashboardData>[2], refreshing = false) {
        const version = ++loadVersion.current
        const comparisonVersion = ++comparisonRequestVersion.current
        const historyVersion = ++historyRequestVersion.current
        appliedHistory.current = historySelection
        appliedComparison.current = returnSelection
        lastRefresh.current = Date.now()
        setRefreshIssue(false)
        setHistoryLoading(false)
        setReturnLoading(false)
        if (!refreshing) {
            setLoading(false)
            setDashboardReady(true)
            setError('')
            setIssues({})
            setPendingSections(Object.fromEntries(dashboardSectionKeys.map(key => [key, true])))
            setEmptyPortfolio(null)
            setSelectedPortfolioId(portfolioId)
            saveSelectedPortfolioId(portfolioId)
            setAccountingCost(null)
            setPositions([])
            setIncomes([])
            setExpectedIncomes([])
            setExpectedStatus('loading')
            setRealizedResults([])
            setPortfolioHistory(null)
            setBenchmarkComparison([])
            setTotalPortfolioReturns(null)
            setLastTwelveMonthsReturns(null)
            setLastMonthReturns(null)
        }
        void findDashboardExpected(portfolioId).then(rows => {
            if (version !== loadVersion.current) return
            setExpectedIncomes(rows)
            setExpectedStatus('ready')
        }).catch(failure => {
            if (version !== loadVersion.current) return
            if (refreshing && !failure?.response?.status && expectedStatus === 'ready') {
                setRefreshIssue(true)
                return
            }
            setExpectedIncomes([])
            setExpectedStatus('error')
        })
        try {
            await loadDashboardData(portfolioId, historySelection, returnSelection, data => {
                if (version !== loadVersion.current) return
                if (data.history && historyVersion !== historyRequestVersion.current) return
                if (data.comparison && comparisonVersion !== comparisonRequestVersion.current) return
                const key = Object.keys(data)[0] as keyof DashboardData
                if (refreshing && data[key]?.issue && !issues[key] && !pendingSections[key]) {
                    setRefreshIssue(true)
                    return
                }
                if (data.accounting) {
                    const open = data.accounting.data?.filter(p => p.quantity > 0)
                    setAccountingCost(open?.reduce((sum, p) => sum + p.totalCost, 0) ?? null)
                }
                if (data.positions) {
                    setPositions((data.positions.data ?? []).map(separateIndicative))
                }
                if (data.incomes) setIncomes(data.incomes.data ?? [])
                if (data.realized) setRealizedResults(data.realized.data ?? [])
                if (data.history) setPortfolioHistory(data.history.data)
                if (data.comparison) setBenchmarkComparison(data.comparison.data ?? [])
                if (data.total) setTotalPortfolioReturns(data.total.data)
                if (data.year) setLastTwelveMonthsReturns(data.year.data)
                if (data.month) setLastMonthReturns(data.month.data)
                if (data.transactions) setEmptyPortfolio(data.transactions.data === null ? null : data.transactions.data.length === 0)
                setIssues(current => ({ ...current, ...Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value.issue])) }))
                setPendingSections(current => ({ ...current, ...Object.fromEntries(Object.keys(data).map(key => [key, false])) }))
            })
        } catch (error) {
            if (version === loadVersion.current) {
                // Late updates from other requests must not restore data after an authorization failure.
                loadVersion.current++
                setError(dashboardErrorMessage(error))
                setDashboardReady(false)
            }
        }
    }

    useEffect(() => {
        let active = true
        async function loadDashboard() {
            try {
                const data = await findDashboardPortfolios()
                if (!active) return
                setPortfolios(data)
                if (data.length > 0) {
                    await loadPortfolio(data.find(p => p.id === getSelectedPortfolioId())?.id ?? data[0].id, { period: 'ONE_MONTH' }, { period: 'ONE_MONTH' })
                } else {
                    setLoading(false)
                }
            } catch (error) {
                if (active) {
                    setError(dashboardErrorMessage(error))
                    setLoading(false)
                }
            }
        }
        loadDashboard()
        // Captura os objetos ref durante o efeito; a limpeza invalida respostas pendentes.
        const loadRef = loadVersion
        const comparisonRef = comparisonRequestVersion
        const historyRef = historyRequestVersion
        return () => {
            active = false
            loadRef.current++
            comparisonRef.current++
            historyRef.current++
        }
    }, [])

    async function submitPortfolioDeletion(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const target = portfolios.find(p => p.id === deleteTargetId)
        if (!target || deleteConfirmation !== target.name || portfolioSaving) return
        setPortfolioSaving(true)
        setPortfolioActionError('')
        try {
            await deletePortfolio(target.id)
        } catch {
            setPortfolioActionError('Não foi possível excluir a carteira. Nenhum dado foi removido da interface.')
            setPortfolioSaving(false)
            return
        }

        const remaining = portfolios.filter(p => p.id !== target.id)
        setPortfolios(remaining)
        setDeleteTargetId(null)
        setDeleteConfirmation('')
        setPortfolioActionsOpen(false)
        setPortfolioAction(null)
        setPortfolioMenuOpen(false)
        setPortfolioNotice(`Carteira "${target.name}" excluída.`)
        try {
            if (selectedPortfolioId === target.id) {
                // Descarta respostas atrasadas da carteira excluída.
                loadVersion.current++
                clearSelectedPortfolioId()
                if (remaining.length > 0) {
                    await handlePortfolioChange(remaining[0].id)
                } else {
                    setSelectedPortfolioId(null)
                    setAccountingCost(null)
                    setPositions([])

                    setIncomes([])
                    setRealizedResults([])
                    setPortfolioHistory(null)
                    setBenchmarkComparison([])
                    setTotalPortfolioReturns(null)
                    setLastTwelveMonthsReturns(null)
                    setLastMonthReturns(null)
                    setIssues({})
                    setError('')
                    setEmptyPortfolio(null)
                    setPendingSections({})
                    setDashboardReady(false)
                    setLoading(false)
                }
            }
        } finally {
            setPortfolioSaving(false)
        }
    }

    const refreshDashboard = useEffectEvent((changed: boolean, portfolio?: number) => {
        const id = selectedPortfolioId
        if (id === null || !dashboardReady || (portfolio !== undefined && portfolio !== id)) return
        if (!changed) {
            if (document.hidden || historyLoading || returnLoading || Date.now() - lastRefresh.current < 15_000) return
            const validRange = (key: string, selection: typeof appliedHistory.current) =>
                selection.period === 'CUSTOM'
                    ? dashboardFresh(id, key, 'CUSTOM', selection.startDate, selection.endDate)
                    : dashboardFresh(id, key, selection.period)
            if (dashboardSectionKeys.every(key => {
                if (key === 'history') return validRange(key, appliedHistory.current)
                if (key === 'comparison') return validRange(key, appliedComparison.current)
                return dashboardFresh(id, key)
            }) && dashboardFresh(id, 'expected')) return
        }
        // Custom input fields may contain edits that the user hasn't submitted yet.
        void loadPortfolio(id, appliedHistory.current, appliedComparison.current, true)
    })
    useEffect(() => {
        const unsubscribe = onDashboardChange(id => refreshDashboard(true, id))
        const focus = () => refreshDashboard(false)
        window.addEventListener('focus', focus)
        document.addEventListener('visibilitychange', focus)
        return () => {
            unsubscribe()
            window.removeEventListener('focus', focus)
            document.removeEventListener('visibilitychange', focus)
        }
    }, [])

    async function handlePortfolioChange(portfolioId: number) {
        const nextHistoryPeriod = historyPeriod === 'CUSTOM' && (!customStartDate || !customEndDate) ? 'ONE_MONTH' : historyPeriod
        const nextReturnPeriod = returnPeriod === 'CUSTOM' && (!returnCustomStartDate || !returnCustomEndDate) ? 'ONE_MONTH' : returnPeriod
        setHistoryPeriod(nextHistoryPeriod)
        setReturnPeriod(nextReturnPeriod)
        await loadPortfolio(portfolioId,
            { period: nextHistoryPeriod, startDate: customStartDate, endDate: customEndDate },
            { period: nextReturnPeriod, startDate: returnCustomStartDate, endDate: returnCustomEndDate })
    }

    function startPortfolioAction(action: 'create' | 'rename', targetId?: number) {
        setDeleteTargetId(null)
        setRenameTargetId(action === 'rename' ? (targetId ?? selectedPortfolioId) : null)
        setPortfolioActionsOpen(false)
        setPortfolioAction(action)
        setPortfolioActionError('')
        setPortfolioNotice('')
        setPortfolioDescription('')
        setPortfolioName(action === 'rename'
            ? portfolios.find(p => p.id === (targetId ?? selectedPortfolioId))?.name ?? '' : '')
    }

    async function submitPortfolioAction(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const name = portfolioName.trim()
        if (!name || name.length > 100 || !portfolioAction || portfolioSaving) return
        if (portfolioAction === 'rename' && renameTargetId === null) return
        setPortfolioSaving(true)
        setPortfolioActionError('')
        try {
            if (portfolioAction === 'create') {
                const created = await createPortfolio(name, portfolioDescription)
                setPortfolios(current => [...current, created])
                saveSelectedPortfolioId(created.id)
                setPortfolioNotice('Carteira criada e selecionada.')
                await handlePortfolioChange(created.id)
            } else {
                const updated = await renamePortfolio(renameTargetId!, name)
                setPortfolios(current => current.map(p => p.id === updated.id ? updated : p))
                setPortfolioNotice('Nome da carteira atualizado.')
            }
            setPortfolioAction(null)
            setPortfolioMenuOpen(false)
            setRenameTargetId(null)
            setPortfolioName('')
            setPortfolioDescription('')
        } catch {
            setPortfolioActionError(portfolioAction === 'create'
                ? 'Não foi possível criar a carteira. Tente novamente.'
                : 'Não foi possível renomear a carteira. Tente novamente.')
        } finally {
            setPortfolioSaving(false)
        }
    }

    async function handleHistoryPeriodChange(
        period: PortfolioHistoryPeriod,
    ) {

        if (selectedPortfolioId === null) {
            return
        }

        if (period === 'CUSTOM') {

            historyRequestVersion.current++
            setHistoryLoading(false)
            setHistoryPeriod('CUSTOM')
            setError('')

            return
        }

        setHistoryPeriod(period)
        appliedHistory.current = { period }
        const requestVersion = ++historyRequestVersion.current
        const portfolioVersion = loadVersion.current

        try {

            setHistoryLoading(true)
            setPortfolioHistory(null)
            setIssues(current => ({ ...current, history: null }))
            setError('')

            const historyData =
                await findPortfolioHistory(
                    selectedPortfolioId,
                    period,
                )

            if (requestVersion !== historyRequestVersion.current || portfolioVersion !== loadVersion.current) return
            setPortfolioHistory(historyData)

        } catch (error) {
            if (requestVersion === historyRequestVersion.current && portfolioVersion === loadVersion.current) {
                setIssues(current => ({ ...current, history: dashboardErrorMessage(error) }))
            }
        } finally {
            if (requestVersion === historyRequestVersion.current && portfolioVersion === loadVersion.current) {
                setHistoryLoading(false)
            }
        }
    }

    async function handleCustomHistorySubmit() {

        if (selectedPortfolioId === null) {
            return
        }

        if (!customStartDate || !customEndDate) {

            setError(
                'Informe a data inicial e a data final do período personalizado.',
            )

            return
        }

        if (customEndDate < customStartDate) {

            setError(
                'A data final não pode ser anterior à data inicial.',
            )

            return
        }

        appliedHistory.current = { period: 'CUSTOM', startDate: customStartDate, endDate: customEndDate }
        const requestVersion = ++historyRequestVersion.current
        const portfolioVersion = loadVersion.current
        try {

            setHistoryLoading(true)
            setPortfolioHistory(null)
            setIssues(current => ({ ...current, history: null }))
            setError('')

            const historyData =
                await findPortfolioHistory(
                    selectedPortfolioId,
                    'CUSTOM',
                    customStartDate,
                    customEndDate,
                )

            if (requestVersion !== historyRequestVersion.current || portfolioVersion !== loadVersion.current) return
            setPortfolioHistory(historyData)

        } catch (error) {
            if (requestVersion === historyRequestVersion.current && portfolioVersion === loadVersion.current) {
                setIssues(current => ({ ...current, history: dashboardErrorMessage(error) }))
            }
        } finally {
            if (requestVersion === historyRequestVersion.current && portfolioVersion === loadVersion.current) {
                setHistoryLoading(false)
            }
        }
    }

    async function handleReturnPeriodChange(
        period: PortfolioHistoryPeriod,
    ) {

        if (selectedPortfolioId === null) {
            return
        }

        if (period === 'CUSTOM') {
            comparisonRequestVersion.current++
            setReturnLoading(false)
            setReturnPeriod('CUSTOM')
            setError('')
            return
        }

        setReturnPeriod(period)
        appliedComparison.current = { period }
        const requestVersion = ++comparisonRequestVersion.current
        const portfolioVersion = loadVersion.current

        try {
            setReturnLoading(true)
            setBenchmarkComparison([])
            setIssues(current => ({ ...current, comparison: null }))
            setError('')

            const benchmarkComparisonData =
                await findBenchmarkComparison(
                    selectedPortfolioId,
                    period,
                )

            if (requestVersion !== comparisonRequestVersion.current || portfolioVersion !== loadVersion.current) return
            setBenchmarkComparison(benchmarkComparisonData)

        } catch (error) {
            if (requestVersion === comparisonRequestVersion.current && portfolioVersion === loadVersion.current) {
                setIssues(current => ({ ...current, comparison: dashboardErrorMessage(error) }))
            }
        } finally {
            if (requestVersion === comparisonRequestVersion.current && portfolioVersion === loadVersion.current) {
                setReturnLoading(false)
            }
        }
    }

    async function handleCustomReturnSubmit() {

        if (selectedPortfolioId === null) {
            return
        }

        if (!returnCustomStartDate || !returnCustomEndDate) {
            setError(
                'Informe a data inicial e a data final do período personalizado.',
            )
            return
        }

        if (returnCustomEndDate < returnCustomStartDate) {
            setError(
                'A data final não pode ser anterior à data inicial.',
            )
            return
        }

        appliedComparison.current = { period: 'CUSTOM', startDate: returnCustomStartDate, endDate: returnCustomEndDate }
        const requestVersion = ++comparisonRequestVersion.current
        const portfolioVersion = loadVersion.current
        try {
            setReturnLoading(true)
            setBenchmarkComparison([])
            setIssues(current => ({ ...current, comparison: null }))
            setError('')

            const benchmarkComparisonData =
                await findBenchmarkComparison(
                    selectedPortfolioId,
                    'CUSTOM',
                    returnCustomStartDate,
                    returnCustomEndDate,
                )

            if (requestVersion !== comparisonRequestVersion.current || portfolioVersion !== loadVersion.current) return
            setBenchmarkComparison(benchmarkComparisonData)

        } catch (error) {
            if (requestVersion === comparisonRequestVersion.current && portfolioVersion === loadVersion.current) {
                setIssues(current => ({ ...current, comparison: dashboardErrorMessage(error) }))
            }
        } finally {
            if (requestVersion === comparisonRequestVersion.current && portfolioVersion === loadVersion.current) {
                setReturnLoading(false)
            }
        }
    }

    function gap(series: PortfolioReturnResponse | null) {
        if (!series?.incomplete) return null
        const reasons = {
            PUBLICATION_PENDING: 'Publicação pendente',
            SESSION_MISSING: 'Pregão sem cobertura confirmada',
            ASSET_MISSING: 'Ativo sem cotação no pregão',
            SUSPENDED: 'Negociação suspensa',
            NO_TRADE: 'Ativo sem negociação',
        }
        const stop = series.interruption
        if (stop?.internal) return `Lacuna interna em ${stop.date.split('-').reverse().join('/')} · ${stop.ticker ?? 'Histórico indisponível'}`
        if (series.status === 'UNAVAILABLE') return 'Histórico insuficiente para o cálculo.'
        return 'Histórico incompleto. Intervalo confirmado de '
            + series.startDate.split('-').reverse().join('/') + ' a ' + series.endDate.split('-').reverse().join('/') + '.'
            + (stop && reasons[stop.reason] && typeof stop.date === 'string'
                ? ' ' + reasons[stop.reason] + ' em ' + stop.date.split('-').reverse().join('/') + '.' : '')
    }

    function historicalPercent(series: PortfolioReturnResponse | null) {
        if (series?.totalReturn == null || series.status === 'UNAVAILABLE' || series.interruption?.internal) return null
        if (series.incomplete && series.status !== 'PARTIAL') return null
        return series.totalReturn * 100
    }

    const totalWeightedReturn =
        historicalPercent(totalPortfolioReturns)

    const lastTwelveMonthsWeightedReturn =
        historicalPercent(lastTwelveMonthsReturns)


    const monthlyReturnRows = useMemo(() => {

        if (!totalPortfolioReturns || totalPortfolioReturns.points.length === 0) {
            return []
        }

        const points = [...totalPortfolioReturns.points]
            .sort((a, b) => a.date.localeCompare(b.date))

        const years = new Map<
            number,
            {
                months: (number | null)[]
                annualFactor: number
                accumulatedFactor: number
            }
        >()

        let accumulatedFactor = 1

        for (const point of points) {
            // An unfinished month cannot be shown as a completed monthly factor.
            if (totalPortfolioReturns.incomplete && point.date.slice(0, 7) === totalPortfolioReturns.endDate.slice(0, 7)) continue

            const [yearText, monthText] = point.date.split('-')
            const year = Number(yearText)
            const monthIndex = Number(monthText) - 1
            const dailyFactor = 1 + point.dailyReturn

            if (!years.has(year)) {
                years.set(year, {
                    months: Array(12).fill(null),
                    annualFactor: 1,
                    accumulatedFactor,
                })
            }

            const yearData = years.get(year)!
            const currentMonthReturn = yearData.months[monthIndex]
            const currentMonthFactor =
                currentMonthReturn === null
                    ? 1
                    : 1 + currentMonthReturn

            yearData.months[monthIndex] =
                currentMonthFactor * dailyFactor - 1

            yearData.annualFactor *= dailyFactor
            accumulatedFactor *= dailyFactor
            yearData.accumulatedFactor = accumulatedFactor
        }

        return Array.from(years.entries())
            .map(([year, data]) => ({
                year,
                months: data.months,
                annualReturn: data.annualFactor - 1,
                accumulatedReturn: data.accumulatedFactor - 1,
            }))
            .sort((a, b) => b.year - a.year)
    }, [totalPortfolioReturns])

    const valuation = summarizeValuations(positions)
    const missing = positions.filter(p => p.valuationStatus === 'UNAVAILABLE' || p.currentValue === null)
    const staleCount = positions.filter(p => p.quoteStatus === 'STALE').length
    const sessions = positions.flatMap(p => p.sessionDate ? [p.sessionDate] : []).sort()
    const totalCurrentValue = valuation.value
    // When valuations arrive, use the cost from that same accounting snapshot.
    const valued = !pendingSections.positions && !issues.positions
    const totalCost = valued ? valuation.totalCost : accountingCost
    const staleQuotes = positions.filter(p => !p.quoteStatus && p.source === 'Brapi' && p.referenceTime && p.reason)
    const oldestReference = staleQuotes.map(p => p.referenceTime!).sort()[0]
    const totalProfitLoss = valuation.profit
    const profitabilityPercent = valuation.percent

    const totalIncomes =
        incomes.filter(income => income.received).reduce(
            (total, income) =>
                total + income.totalAmount,
            0,
        )

    // Exibir na mesma métrica as previsões manuais e as importadas da B3,
    // mas nunca créditos efetivamente recebidos. Uma correspondência EXATA
    // entre as duas origens é contada uma só vez (sem conciliação automática).
    const manualExpected = incomes.filter(income => income.received === false)
    const expectedKey = (ticker: string, type: string, date: string, quantity: number, amount: number) =>
        // Sem identificacao completa, nao presumir que dois eventos sejam iguais.
        typeof ticker === 'string' && ticker.trim() && typeof type === 'string' && type.trim()
            && typeof date === 'string' && date.trim() && Number.isFinite(quantity) && Number.isFinite(amount)
            ? JSON.stringify([ticker.trim().toUpperCase(), type, date, quantity, Math.round(amount * 100)])
            : null
    const manualMatches = new Map<string, number>()
    for (const income of manualExpected) {
        const key = expectedKey(income.assetTicker, income.type, income.paymentDate, income.quantity, income.totalAmount)
        if (key !== null) manualMatches.set(key, (manualMatches.get(key) ?? 0) + 1)
    }
    const b3OnlyExpected = expectedIncomes.filter(item => {
        const key = expectedKey(item.assetTicker, item.type, item.expectedPaymentDate, item.quantity, item.expectedNetAmount)
        if (key === null) return true
        const matches = manualMatches.get(key) ?? 0
        if (matches === 0) return true
        manualMatches.set(key, matches - 1)
        return false
    })
    const totalExpectedIncomes = manualExpected.reduce((sum, item) => sum + item.totalAmount, 0)
        + b3OnlyExpected.reduce((sum, item) => sum + item.expectedNetAmount, 0)
    const manualIncomeUnavailable = pendingSections.incomes || !!issues.incomes
        || incomes.some(i => typeof i.received !== 'boolean' || !Number.isFinite(i.totalAmount))

    const totalRealizedProfitLoss =
        realizedResults.reduce(
            (total, result) =>
                total + result.realizedProfitLoss,
            0,
        )

    function metricValue(key: keyof DashboardIssues, value: string) {
        return pendingSections[key] ? 'Carregando...' : issues[key] ? 'Indisponível' : value
    }

    function returnValue(key: keyof DashboardIssues, value: number | null, confirmedAlternative = false) {
        const formatted = value === null ? 'Sem dados suficientes' : (value >= 0 ? '+' : '') + formatPercentage(value) + '%'
        return confirmedAlternative && value !== null ? formatted : metricValue(key, formatted)
    }

    function returnClass(value: number | null, key?: keyof DashboardIssues, confirmedAlternative = false) {
        return value === null || (!confirmedAlternative && key && (issues[key] || pendingSections[key])) ? '' : value >= 0 ? 'positive' : 'negative'
    }

    function formatCurrency(value: number | null) {
        if (value === null) return 'Indisponível'

        return new Intl.NumberFormat(
            'pt-BR',
            {
                style: 'currency',
                currency: 'BRL',
            },
        ).format(value)
    }

    function formatCompactCurrency(value: number) {

        return new Intl.NumberFormat(
            'pt-BR',
            {
                style: 'currency',
                currency: 'BRL',
                notation: 'compact',
                maximumFractionDigits: 1,
            },
        ).format(value)
    }

    function formatPercentage(value: number | null) {
        if (value === null) return 'Indisponível'

        return new Intl.NumberFormat(
            'pt-BR',
            {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            },
        ).format(value)
    }

    const comparisonRange = selectedDateRange(returnPeriod, benchmarkComparison.map(point => point.date), returnCustomStartDate, returnCustomEndDate)
    const historyRange = selectedDateRange(historyPeriod, portfolioHistory?.points.map(point => point.date) ?? [], customStartDate, customEndDate)
    const comparisonChartData = chartDataInRange(benchmarkComparison, comparisonRange).map(point => ({
        ...point,
        portfolioReturnPercent: point.portfolioReturn * 100,
        originalPercent: (point.originalPortfolioReturn ?? point.portfolioReturn) * 100,
        cdiReturnPercent: point.cdiReturn === null ? null : point.cdiReturn * 100,
        ibovReturnPercent: point.ibovReturn === null ? null : point.ibovReturn * 100,
    }))
    const historyChartData = chartDataInRange(portfolioHistory?.points ?? [], historyRange)
    const hasCdi = comparisonChartData.some(p => p.cdiReturn !== null)
    const hasIbov = comparisonChartData.some(p => p.ibovReturn !== null)
    const cdiNotice = benchmarkAvailability(comparisonChartData.map(p => p.cdiReturn), 'CDI', comparisonChartData.map(p => p.cdiStatus))
    const ibovNotice = benchmarkAvailability(comparisonChartData.map(p => p.ibovReturn), 'IBOV', comparisonChartData.map(p => p.ibovStatus))
    const comparisonIncomplete = comparisonChartData.some(p => p.portfolioIncomplete)
    const comparisonAxisRange = observedAxisRange(comparisonChartData, comparisonRange)
    const historyAxisRange = observedAxisRange(historyChartData, historyRange)
    // The comparison API computes its portfolio series from the same return service.
    // If the independent 1M card request fails, reuse that *confirmed* series only
    // when it covers the entire requested starting boundary. Never extrapolate a
    // partial period or use comparison data from 3M/1Y as a 1M result.
    const confirmedMonthComparison = returnPeriod === 'ONE_MONTH'
        && !issues.comparison && !pendingSections.comparison && !returnLoading
        && comparisonRange != null && comparisonChartData.length > 0
        && comparisonChartData[0].timestamp <= comparisonRange.start + 86400000
        && comparisonChartData[comparisonChartData.length - 1].timestamp >= comparisonRange.end - 86400000
        && !lastMonthReturns?.incomplete && lastMonthReturns?.status !== 'UNAVAILABLE'
        && !comparisonIncomplete && comparisonChartData.every(point => Number.isFinite(point.originalPercent))
        ? comparisonChartData[comparisonChartData.length - 1] : null
    const monthRecoveredFromComparison = lastMonthReturns?.totalReturn == null
        && confirmedMonthComparison !== null
    const lastMonthWeightedReturn = monthRecoveredFromComparison
        ? confirmedMonthComparison.originalPercent : historicalPercent(lastMonthReturns)
    const visibleIssues: DashboardIssues = { ...issues }
    if (monthRecoveredFromComparison) visibleIssues.month = null
    if (valued) visibleIssues.accounting = null


    if (loading && portfolios.length === 0) {

        return (
            <>
                <Header />

                <main className="dashboard-container">

                    <PageHeading title="Dashboard" description="Carregando seus investimentos..." />
                    <MarketTicker />

                </main>
            </>
        )
    }

    return (
        <>
            <Header />

            <main className="dashboard-container">

                <div className="dashboard-heading">

                    <div>

                        <h1>Dashboard</h1>

                        <p>
                            Visão geral dos seus investimentos.
                        </p>

                    </div>

                    <div className="dashboard-portfolio-selector" style={{ minWidth: 'min(320px, 90vw)', position: 'relative' }}>
                        <span id="dashboard-portfolio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>Carteira</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <button type="button" aria-label="Carteira" aria-expanded={portfolioMenuOpen}
                                aria-controls="dashboard-portfolio-menu" disabled={loading || portfolioSaving}
                                onClick={() => { setPortfolioMenuOpen(open => !open); setPortfolioActionsOpen(false) }}
                                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', textAlign: 'left', padding: '0.75rem', border: '1px solid #bcc9db', borderRadius: '6px', background: '#fff', color: '#193a62', fontWeight: 600 }}>
                                <span style={{ overflowWrap: 'anywhere' }}>
                                    {portfolios.find(p => p.id === selectedPortfolioId)?.name ?? 'Selecionar carteira'}
                                </span>
                                <span aria-hidden="true">▾</span>
                            </button>
                            <button type="button" aria-label="Ações da carteira selecionada" aria-expanded={portfolioActionsOpen}
                                aria-controls="dashboard-portfolio-actions" title="Gerenciar carteira selecionada"
                                disabled={loading || portfolioSaving || selectedPortfolioId === null}
                                onClick={() => { setPortfolioActionsOpen(open => !open); setPortfolioMenuOpen(false) }}
                                style={{ flexShrink: 0, padding: '0.5rem 0.7rem', border: '1px solid #bcc9db', borderRadius: '6px', background: '#fff', color: '#193a62', fontSize: '1.3rem', cursor: 'pointer' }}>⋯</button>
                        </div>
                        {portfolioMenuOpen && (
                            <div id="dashboard-portfolio-menu" aria-label="Carteiras disponíveis"
                                style={{ position: 'absolute', top: '100%', left: 0, width: 'calc(100% - 3.2rem)', maxHeight: 'min(65vh, 380px)', overflowY: 'auto', background: 'white', border: '1px solid #d5dfeb', boxShadow: '0 8px 22px #1b345322', borderRadius: '8px', zIndex: 20, padding: '0.4rem' }}>
                                {portfolios.map(p => (
                                    <button key={p.id} type="button" aria-label={`Selecionar ${p.name}`}
                                        disabled={portfolioSaving}
                                        onClick={() => {
                                            setPortfolioMenuOpen(false)
                                            setPortfolioNotice('')
                                            setPortfolioActionError('')
                                            void handlePortfolioChange(p.id)
                                        }}
                                        style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere', border: 0, borderBottom: '1px solid #edf1f5', background: 'transparent', color: '#193a62', padding: '0.75rem', cursor: 'pointer' }}>
                                        <span aria-hidden="true" style={{ marginRight: '0.5rem' }}>{p.id === selectedPortfolioId ? '✓' : ' '}</span>{p.name}
                                    </button>
                                ))}
                                <button type="button" onClick={() => { startPortfolioAction('create'); setPortfolioMenuOpen(false) }}
                                    style={{ width: '100%', border: 0, textAlign: 'left', background: 'transparent', padding: '0.8rem', fontWeight: 600, color: '#193a62', cursor: 'pointer' }}>+ Criar nova carteira</button>
                            </div>
                        )}
                        {portfolioActionsOpen && selectedPortfolioId !== null && (
                            <div id="dashboard-portfolio-actions" aria-label="Gerenciar carteira"
                                style={{ position: 'absolute', top: '100%', right: 0, width: '185px', padding: '0.35rem', border: '1px solid #d5dfeb', borderRadius: '8px', background: '#fff', boxShadow: '0 8px 22px #1b345322', zIndex: 21 }}>
                                <button type="button" aria-label="Renomear carteira selecionada"
                                    onClick={() => { startPortfolioAction('rename'); setPortfolioActionsOpen(false) }}
                                    style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, background: 'transparent', padding: '0.7rem', color: '#193a62', cursor: 'pointer' }}>Renomear</button>
                                <button type="button" aria-label="Excluir carteira selecionada"
                                    onClick={() => { setDeleteTargetId(selectedPortfolioId); setDeleteConfirmation(''); setPortfolioActionsOpen(false); setPortfolioAction(null); setPortfolioActionError(''); setPortfolioNotice('') }}
                                    style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, background: 'transparent', padding: '0.7rem', color: '#9d2d2d', cursor: 'pointer' }}>Excluir</button>
                            </div>
                        )}
                        {(deleteTargetId !== null || portfolioAction !== null) && (
                            <div role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !portfolioSaving) { setDeleteTargetId(null); setDeleteConfirmation(''); setPortfolioAction(null); setPortfolioActionError('') } }}
                                style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(12, 27, 46, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
                                <div role="dialog" aria-modal="true" aria-label={deleteTargetId !== null ? 'Confirmar exclusão de carteira' : portfolioAction === 'create' ? 'Criar carteira' : 'Renomear carteira'}
                                    style={{ width: 'min(100%, 440px)', maxHeight: '90vh', overflowY: 'auto', background: '#fff', borderRadius: '12px', padding: '1.5rem', boxShadow: '0 20px 50px #0c1b2e55', color: '#193a62' }}>
                                    {deleteTargetId !== null && portfolios.some(p => p.id === deleteTargetId) ? (
                                        <form onSubmit={submitPortfolioDeletion}>
                                            <h2 style={{ marginTop: 0 }}>Excluir carteira definitivamente?</h2>
                                            <p style={{ lineHeight: 1.6 }}>
                                                A carteira <strong>{portfolios.find(p => p.id === deleteTargetId)?.name}</strong> e todo o seu histórico,
                                                incluindo transações, proventos, importações B3 e estornos, serão apagados permanentemente.
                                                Esta ação não pode ser desfeita.
                                            </p>
                                            <label htmlFor="dashboard-delete-name">Digite o nome exato da carteira para confirmar</label>
                                            <input id="dashboard-delete-name" autoFocus autoComplete="off"
                                                value={deleteConfirmation} disabled={portfolioSaving}
                                                onChange={event => setDeleteConfirmation(event.target.value)}
                                                style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: '0.5rem' }} />
                                            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                                                <button type="submit" disabled={portfolioSaving || deleteConfirmation !== portfolios.find(p => p.id === deleteTargetId)?.name}>
                                                    Excluir definitivamente
                                                </button>
                                                <button type="button" disabled={portfolioSaving}
                                                    onClick={() => { setDeleteTargetId(null); setDeleteConfirmation(''); setPortfolioActionError('') }}>Cancelar</button>
                                            </div>
                                        </form>
                                    ) : portfolioAction !== null ? (
                                        <form onSubmit={submitPortfolioAction}>
                                            <h2 style={{ marginTop: 0 }}>{portfolioAction === 'create' ? 'Criar nova carteira' : 'Renomear carteira'}</h2>
                                            <label htmlFor="dashboard-portfolio-name">
                                                {portfolioAction === 'create' ? 'Nome da nova carteira' : 'Novo nome da carteira'}
                                            </label>
                                            <input id="dashboard-portfolio-name" maxLength={100} required autoFocus
                                                value={portfolioName} disabled={portfolioSaving}
                                                onChange={event => setPortfolioName(event.target.value)}
                                                style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: '0.5rem' }} />
                                            {portfolioAction === 'create' && <>
                                                <label htmlFor="dashboard-portfolio-description">Descrição (opcional)</label>
                                                <textarea id="dashboard-portfolio-description" maxLength={255}
                                                    value={portfolioDescription} disabled={portfolioSaving}
                                                    onChange={event => setPortfolioDescription(event.target.value)}
                                                    style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: '0.5rem' }} />
                                            </>}
                                            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                                                <button type="submit" disabled={portfolioSaving || !portfolioName.trim()}>
                                                    {portfolioAction === 'create' ? 'Criar e selecionar' : 'Salvar nome'}
                                                </button>
                                                <button type="button" disabled={portfolioSaving}
                                                    onClick={() => { setPortfolioAction(null); setPortfolioActionError('') }}>Cancelar</button>
                                            </div>
                                        </form>
                                    ) : null}
                                    {portfolioActionError && <p role="alert">{portfolioActionError}</p>}
                                </div>
                            </div>
                        )}
                        {portfolioNotice && <p role="status">{portfolioNotice}</p>}
                    </div>
                </div>

                <MarketTicker />
                {refreshIssue && dashboardReady && <p role="alert">Atualização parcial. Alguns indicadores mantêm os últimos dados disponíveis.</p>}

                {error && (

                    <div className="dashboard-error" role="alert">
                        {error}
                    </div>
                )}

                {loading ? <p role="status">Carregando dados da carteira...</p> : portfolios.length === 0 ? (error ? null : (

                    <section className="dashboard-card dashboard-return-section">

                        <p>
                            Nenhuma carteira encontrada.
                        </p>

                    </section>

                )) : !dashboardReady ? null : (
                    <>
                        {emptyPortfolio === true && <p role="status">Esta carteira ainda não possui transações. As métricas serão exibidas conforme houver dados.</p>}
                        <DashboardIssuesSummary issues={visibleIssues} />

                        <div className="dashboard-overview">
                        <div className="dashboard-metrics" role="region" aria-label="Indicadores da carteira">

                            <article className="dashboard-metric-card">

                                <span>
                                    {valuation.partial ? 'Patrimônio parcialmente avaliado' : oldestReference || sessions.length ? 'Último patrimônio avaliado' : 'Patrimônio atual'}
                                </span>

                                <strong>{metricValue('positions', formatCurrency(totalCurrentValue))}</strong>

                                <small>
                                    {valuation.partial ? 'Subtotal das posições avaliadas. Custo sem avaliação: ' + formatCurrency(valuation.missingCost) : oldestReference || sessions.length ? 'Últimos preços disponíveis' : 'Valor atual das posições'}
                                    {missing.length > 0 && ' · Sem preço para ' + missing.map(instrumentName).join(', ')}
                                    {staleCount > 0 && ' · Cotações defasadas (' + staleCount + ')'}
                                    {sessions.length > 0 && ' · Pregão mais antigo em ' + sessions[0].split('-').reverse().join('/')}
                                    {valuation.estimated && ' • Inclui remuneração contratual estimada.'}
                                    {oldestReference && <> • Cotações defasadas ({staleQuotes.length}). Referência mais antiga em {new Date(oldestReference).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</>}
                                </small>

                            </article>

                            <article className="dashboard-metric-card">

                                <span>
                                    Resultado não realizado
                                </span>

                                <strong className={returnClass(totalProfitLoss, 'positions')}>{metricValue('positions', (totalProfitLoss !== null && totalProfitLoss >= 0 ? '+' : '') + formatCurrency(totalProfitLoss))}</strong>

                                <small>
                                    {valuation.partial ? 'Resultado apenas das posições avaliadas' : 'Ganho ou perda das posições atuais'}
                                </small>

                            </article>

                            <article className="dashboard-metric-card">

                                <span>
                                    Resultado realizado
                                </span>

                                <strong className={returnClass(totalRealizedProfitLoss, 'realized')}>{metricValue('realized', (totalRealizedProfitLoss >= 0 ? '+' : '') + formatCurrency(totalRealizedProfitLoss))}</strong>

                                <small>
                                    Ganho ou perda nas vendas
                                </small>

                            </article>

                            <article className="dashboard-metric-card">

                                <span>
                                    Resultado sobre custo
                                </span>

                                <strong className={returnClass(profitabilityPercent, 'positions')}>{returnValue('positions', profitabilityPercent)}</strong>

                                <small>
                                    {valuation.partial ? 'Variação sobre o custo das posições avaliadas' : 'Variação das posições atuais sobre o custo'}
                                </small>

                            </article>

                            <article className="dashboard-metric-card">

                                <span>
                                    Custo investido
                                </span>

                                <strong>{valued ? formatCurrency(totalCost) : metricValue('accounting', formatCurrency(totalCost))}</strong>

                                <small>
                                    Capital das posições atuais
                                </small>

                            </article>

                            <article className="dashboard-metric-card">

                                <span>
                                    Proventos recebidos
                                </span>

                                <strong>{metricValue('incomes', formatCurrency(totalIncomes))}</strong>

                                <small>
                                    Pagamentos até hoje
                                </small>

                            </article>

                            <article className="dashboard-metric-card">
                                <span>Proventos previstos</span>
                                <strong>{expectedStatus === 'loading' || pendingSections.incomes ? 'Carregando...' :
                                    expectedStatus === 'error' || manualIncomeUnavailable ? 'Indisponível' : formatCurrency(totalExpectedIncomes)}</strong>
                                <small>Pagamentos previstos (cadastro manual e B3)</small>
                            </article>


                                <article className="dashboard-metric-card">

                                    <span>
                                        Rentabilidade total
                                    </span>

                                    <strong className={returnClass(totalWeightedReturn, 'total')}>
                                        {returnValue('total', totalWeightedReturn)}
                                    </strong>

                                    {totalPortfolioReturns?.status === 'PARTIAL'
                                        ? <PartialReturn series={totalPortfolioReturns} />
                                        : <small>
                                            {gap(totalPortfolioReturns) ?? 'Desde o primeiro lançamento da carteira'}
                                        </small>}

                                </article>

                                <article className="dashboard-metric-card">

                                    <span>
                                        Últimos 12 meses
                                    </span>

                                    <strong className={returnClass(lastTwelveMonthsWeightedReturn, 'year')}>
                                        {returnValue('year', lastTwelveMonthsWeightedReturn)}
                                    </strong>

                                    {lastTwelveMonthsReturns?.status === 'PARTIAL'
                                        ? <PartialReturn series={lastTwelveMonthsReturns} />
                                        : <small>
                                            {gap(lastTwelveMonthsReturns) ?? 'Rentabilidade ponderada no período'}
                                        </small>}

                                </article>

                                <article className="dashboard-metric-card">

                                    <span>
                                        Último mês
                                    </span>

                                    <strong className={returnClass(lastMonthWeightedReturn, 'month', monthRecoveredFromComparison)}>
                                        {returnValue('month', lastMonthWeightedReturn, monthRecoveredFromComparison)}
                                    </strong>

                                    {lastMonthReturns?.status === 'PARTIAL'
                                        ? <PartialReturn series={lastMonthReturns} />
                                        : <small>
                                            {gap(lastMonthReturns) ?? 'Rentabilidade ponderada no período'}
                                            {monthRecoveredFromComparison && ' · Confirmada pela série da carteira até ' + fullDateLabel(confirmedMonthComparison!.timestamp)}
                                        </small>}

                                </article>


                        </div>
                        {valued && <IndicativeComparison key={selectedPortfolioId} positions={positions} />}
                        </div>

                        <div className="dashboard-charts-grid" aria-label="Gráficos de desempenho da carteira">
                        <section className="dashboard-card dashboard-return-section">

                            <div className="dashboard-return-header">

                                <h2>Rentabilidade ponderada</h2>

                                <div className="dashboard-return-controls">

                                    <p>
                                        Desempenho da carteira neutralizando compras e vendas e considerando os proventos recebidos.
                                    </p>

                                    <div className="dashboard-return-periods">

                                        {historyPeriods.map(
                                            (period) => (

                                                <button
                                                    key={period.value}
                                                    type="button"
                                                    className={
                                                        returnPeriod === period.value
                                                            ? 'active'
                                                            : ''
                                                    }
                                                    disabled={returnLoading || pendingSections.comparison}
                                                    onClick={() =>
                                                        handleReturnPeriodChange(
                                                            period.value,
                                                        )
                                                    }
                                                >
                                                    {period.label}
                                                </button>
                                            ),
                                        )}

                                    </div>

                                </div>

                            </div>

                            {returnPeriod === 'CUSTOM' && (

                                <div className="dashboard-return-custom">

                                    <div>
                                        <label htmlFor="return-start-date">
                                            Data inicial
                                        </label>

                                        <input
                                            id="return-start-date"
                                            type="date"
                                            value={returnCustomStartDate}
                                            onChange={(event) =>
                                                setReturnCustomStartDate(
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </div>

                                    <div>
                                        <label htmlFor="return-end-date">
                                            Data final
                                        </label>

                                        <input
                                            id="return-end-date"
                                            type="date"
                                            value={returnCustomEndDate}
                                            onChange={(event) =>
                                                setReturnCustomEndDate(
                                                    event.target.value,
                                                )
                                            }
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        disabled={returnLoading || pendingSections.comparison}
                                        onClick={handleCustomReturnSubmit}
                                    >
                                        Aplicar
                                    </button>

                                </div>
                            )}



                            {comparisonChartData[0]?.originalPortfolioReturn != null && (
                                <p>Base de 0,00% em {fullDateLabel(comparisonChartData[0].timestamp)}.
                                    {hasCdi && ' O CDI usa a taxa do dia útil anterior.'}</p>
                            )}
                            {comparisonIncomplete && <p role="status">Carteira parcial. Exibimos apenas o intervalo confirmado.</p>}
                            {cdiNotice && <p role="status">{cdiNotice}</p>}
                            {ibovNotice && <p role="status">{ibovNotice}</p>}
                            {comparisonRange && comparisonChartData.length > 0 && (
                                <p role="status">Período solicitado: {fullDateLabel(comparisonRange.start)} a {fullDateLabel(comparisonRange.end)}. Dados disponíveis: {fullDateLabel(comparisonChartData[0].timestamp)} a {fullDateLabel(comparisonChartData[comparisonChartData.length - 1].timestamp)}.</p>
                            )}
                            {comparisonRange && comparisonAxisRange && comparisonAxisRange.end < comparisonRange.end &&
                                <p>Comparação disponível somente até {fullDateLabel(comparisonAxisRange.end)}.</p>}
                            {isPartialCoverage(comparisonRange, comparisonChartData) && (
                                <p role="status">O histórico de comparação disponível começa em {fullDateLabel(comparisonChartData[0].timestamp)}. O gráfico mostra apenas datas com dados reais, não todo o período solicitado.</p>
                            )}
                            <div className={`dashboard-return-chart${!returnLoading && !pendingSections.comparison && (issues.comparison || comparisonChartData.length === 0) ? ' dashboard-return-chart--unavailable' : ''}`}>

                                {returnLoading || pendingSections.comparison ? (
                                    <div className="dashboard-history-message">
                                        Carregando rentabilidade...
                                    </div>
                                ) : issues.comparison ? (<p role="alert">{issues.comparison}</p>) : comparisonChartData.length === 0 ? (
                                    <div className="dashboard-history-message">
                                        Nenhuma comparação de rentabilidade disponível.
                                    </div>
                                ) : (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart
                                            data={comparisonChartData}
                                            margin={{
                                                top: 10,
                                                right: 15,
                                                left: 10,
                                                bottom: 5,
                                            }}
                                        >
                                            <CartesianGrid
                                                strokeDasharray="3 3"
                                                vertical={false}
                                            />

                                            <XAxis
                                                dataKey="timestamp"
                                                type="number"
                                                scale="time"
                                                domain={[comparisonAxisRange?.start ?? 'dataMin', comparisonAxisRange?.end ?? 'dataMax']}
                                                ticks={dateAxisTicks(comparisonAxisRange)}
                                                allowDataOverflow
                                                tickFormatter={dateLabel}
                                                minTickGap={30}
                                            />

                                            <YAxis
                                                width={70}
                                                allowDataOverflow
                                                domain={[
                                                    (dataMin: number) =>
                                                        dataMin < 0
                                                            ? Math.floor(dataMin)
                                                            : 0,
                                                    (dataMax: number) =>
                                                        Math.ceil(dataMax * 1.05),
                                                ]}
                                                tickFormatter={(value) =>
                                                    `${formatPercentage(Number(value))}%`
                                                }
                                            />

                                            <Tooltip filterNull
                                                labelFormatter={(_, payload) =>
                                                    payload?.[0]?.payload?.timestamp != null
                                                        ? fullDateLabel(Number(payload[0].payload.timestamp)) : ''
                                                }
                                                formatter={(value, name) => value == null ? null : [
                                                    `${formatPercentage(Number(value))}%`,
                                                    String(name),
                                                ]}
                                            />

                                            <Legend />

                                            <Line
                                                type="monotone"
                                                dataKey="portfolioReturnPercent"
                                                name="Carteira"
                                                stroke="#16834b"
                                                strokeWidth={2.5}
                                                dot={false}
                                                activeDot={{ r: 5 }}
                                            />

                                            {hasCdi && <Line
                                                type="monotone"
                                                dataKey="cdiReturnPercent"
                                                connectNulls={false}
                                                name="CDI"
                                                stroke="#173e6d"
                                                strokeWidth={2}
                                                dot={false}
                                                activeDot={{ r: 4 }}
                                            />}

                                            {hasIbov && <Line
                                                type="monotone"
                                                dataKey="ibovReturnPercent"
                                                connectNulls={false}
                                                name="IBOV"
                                                stroke="#b7791f"
                                                strokeWidth={2}
                                                dot={false}
                                                activeDot={{ r: 4 }}
                                            />}
                                        </LineChart>
                                    </ResponsiveContainer>
                                )}
                            </div>


                        </section>

                        <section className="dashboard-card dashboard-history-section">

                            <div className="dashboard-history-header">

                                <div>

                                    <h2>
                                        Evolução patrimonial
                                    </h2>

                                    <p>
                                        Valor histórico da carteira com base nas posições e cotações de mercado.
                                    </p>

                                </div>

                                <div className="dashboard-history-periods">

                                    {historyPeriods.map(
                                        (period) => (

                                            <button
                                                key={period.value}
                                                type="button"
                                                className={
                                                    historyPeriod ===
                                                    period.value
                                                        ? 'active'
                                                        : ''
                                                }
                                                disabled={
                                                    historyLoading || pendingSections.history
                                                }
                                                onClick={() =>
                                                    handleHistoryPeriodChange(
                                                        period.value,
                                                    )
                                                }
                                            >
                                                {period.label}
                                            </button>
                                        ),
                                    )}

                                </div>

                            </div>

                            {historyPeriod === 'CUSTOM' && (

                                <div className="dashboard-history-custom">

                                    <div>

                                        <label htmlFor="history-start-date">
                                            Data inicial
                                        </label>

                                        <input
                                            id="history-start-date"
                                            type="date"
                                            value={customStartDate}
                                            onChange={(event) =>
                                                setCustomStartDate(
                                                    event.target.value,
                                                )
                                            }
                                        />

                                    </div>

                                    <div>

                                        <label htmlFor="history-end-date">
                                            Data final
                                        </label>

                                        <input
                                            id="history-end-date"
                                            type="date"
                                            value={customEndDate}
                                            onChange={(event) =>
                                                setCustomEndDate(
                                                    event.target.value,
                                                )
                                            }
                                        />

                                    </div>

                                    <button
                                        type="button"
                                        disabled={historyLoading || pendingSections.history}
                                        onClick={
                                            handleCustomHistorySubmit
                                        }
                                    >
                                        Aplicar
                                    </button>

                                </div>
                            )}

                            {historyLoading || pendingSections.history ? (

                                <div className="dashboard-history-message">
                                    Carregando histórico...
                                </div>

                            ) : issues.history ? (<p role="alert">{issues.history}</p>) : !portfolioHistory ||
                            historyChartData.length === 0 ? (

                                <div className="dashboard-history-message">
                                    Nenhum histórico disponível.
                                </div>

                            ) : (

                                <div className="dashboard-history-chart">
                                    {historyRange && historyChartData.length > 0 && (
                                        <p role="status">Período solicitado: {fullDateLabel(historyRange.start)} a {fullDateLabel(historyRange.end)}. Dados disponíveis: {fullDateLabel(historyChartData[0].timestamp)} a {fullDateLabel(historyChartData[historyChartData.length - 1].timestamp)}.</p>
                                    )}
                                    {portfolioHistory && historyRange && Date.parse(portfolioHistory.endDate) < historyRange.end &&
                                        <p>Histórico incompleto. Última data confirmada em {fullDateLabel(Date.parse(portfolioHistory.endDate))}.</p>}
                                    {isPartialCoverage(historyRange, historyChartData) && (
                                        <p role="status">O histórico patrimonial disponível começa em {fullDateLabel(historyChartData[0].timestamp)}. O gráfico foi ajustado aos dados existentes; não há valores anteriores confirmados.</p>
                                    )}

                                    <div className="dashboard-history-plot">
                                    <ResponsiveContainer
                                        width="100%"
                                        height="100%"
                                    >

                                        <LineChart
                                            data={historyChartData}
                                            margin={{
                                                top: 10,
                                                right: 15,
                                                left: 10,
                                                bottom: 5,
                                            }}
                                        >

                                            <CartesianGrid
                                                strokeDasharray="3 3"
                                                vertical={false}
                                            />

                                            <XAxis
                                                dataKey="timestamp"
                                                type="number"
                                                scale="time"
                                                domain={[historyAxisRange?.start ?? 'dataMin', historyAxisRange?.end ?? 'dataMax']}
                                                ticks={dateAxisTicks(historyAxisRange)}
                                                allowDataOverflow
                                                tickFormatter={dateLabel}
                                                minTickGap={30}
                                            />

                                            <YAxis
                                                width={80}
                                                tickFormatter={
                                                    formatCompactCurrency
                                                }
                                            />

                                            <Tooltip
                                                labelFormatter={(_, payload) =>
                                                    payload?.[0]?.payload?.timestamp != null
                                                        ? fullDateLabel(Number(payload[0].payload.timestamp)) : ''
                                                }
                                                formatter={(
                                                    value,
                                                ) => [
                                                    formatCurrency(
                                                        Number(
                                                            value,
                                                        ),
                                                    ),
                                                    'Patrimônio',
                                                ]}
                                            />

                                            <Line
                                                type="monotone"
                                                dataKey="value"
                                                name="Patrimônio"
                                                stroke="#173e6d"
                                                strokeWidth={2.5}
                                                dot={false}
                                                activeDot={{
                                                    r: 5,
                                                }}
                                            />

                                        </LineChart>

                                    </ResponsiveContainer>
                                    </div>

                                </div>
                            )}

                        </section>

                        </div>

                        <details className="dashboard-monthly-disclosure dashboard-card">
                            <summary>Rentabilidade mensal — visualizar histórico detalhado</summary>
                            <div className="dashboard-return-table-section">

                                <div className="dashboard-return-table-heading">
                                    <h3>Rentabilidade mensal</h3>
                                    <p>
                                        Retornos compostos por mês, no ano e acumulados desde o início da carteira.
                                    </p>
                                </div>

                                {totalPortfolioReturns?.incomplete && totalPortfolioReturns.status !== 'UNAVAILABLE' && <p role="status">{gap(totalPortfolioReturns)} O mês incompleto foi omitido. Os acumulados vão até o mês anterior.</p>}
                                {pendingSections.total ? <p role="status">Carregando rentabilidade mensal...</p> : issues.total ? (<p role="alert">{issues.total}</p>) : monthlyReturnRows.length === 0 ? (
                                    <div className="dashboard-history-message">
                                        Nenhuma rentabilidade mensal disponível.
                                    </div>
                                ) : (
                                    <div className="dashboard-return-table-wrapper">
                                        <table className="dashboard-return-table">
                                            <thead>
                                            <tr>
                                                <th>Ano</th>
                                                {monthLabels.map((month) => (
                                                    <th key={month}>{month}</th>
                                                ))}
                                                <th>No ano</th>
                                                <th>Acumulado</th>
                                            </tr>
                                            </thead>

                                            <tbody>
                                            {monthlyReturnRows.map((row) => (
                                                <tr key={row.year}>
                                                    <td className="dashboard-return-year">
                                                        {row.year}
                                                    </td>

                                                    {row.months.map((monthReturn, index) => (
                                                        <td key={`${row.year}-${index}`}>
                                                            {monthReturn === null ? (
                                                                <span className="dashboard-return-empty">—</span>
                                                            ) : (
                                                                <span
                                                                    className={
                                                                        monthReturn >= 0
                                                                            ? 'positive'
                                                                            : 'negative'
                                                                    }
                                                                >
                                                                        {monthReturn >= 0 ? '+' : ''}
                                                                    {formatPercentage(monthReturn * 100)}%
                                                                    </span>
                                                            )}
                                                        </td>
                                                    ))}

                                                    <td>
                                                        <strong
                                                            className={
                                                                row.annualReturn >= 0
                                                                    ? 'positive'
                                                                    : 'negative'
                                                            }
                                                        >
                                                            {row.annualReturn >= 0 ? '+' : ''}
                                                            {formatPercentage(row.annualReturn * 100)}%
                                                        </strong>
                                                    </td>

                                                    <td>
                                                        <strong
                                                            className={
                                                                row.accumulatedReturn >= 0
                                                                    ? 'positive'
                                                                    : 'negative'
                                                            }
                                                        >
                                                            {row.accumulatedReturn >= 0 ? '+' : ''}
                                                            {formatPercentage(row.accumulatedReturn * 100)}%
                                                        </strong>
                                                    </td>
                                                </tr>
                                            ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                            </div>
                        </details>

                        <section className="dashboard-card dashboard-positions-section">

                            <div className="dashboard-section-heading">

                                <div>

                                    <h2>Posições</h2>

                                    <p>
                                        Desempenho atual dos ativos da carteira.
                                    </p>

                                </div>

                            </div>

                            {pendingSections.positions ? (

                                <p>
                                    Carregando posições...
                                </p>

                            ) : issues.positions ? (<p role="alert">{issues.positions}</p>) : positions.length === 0 ? (

                                <p>
                                    Nenhuma posição encontrada.
                                </p>

                            ) : (

                                <AssetClassFilter portfolioId={selectedPortfolioId ?? undefined} positions={positions} />
                            )}

                        </section>

                    </>
                )}

            </main>
        </>
    )
}

export default DashboardPage
