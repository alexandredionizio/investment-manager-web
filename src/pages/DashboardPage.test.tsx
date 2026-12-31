import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AxiosRequestConfig, AxiosResponse } from 'axios'
import { StrictMode, type ReactNode } from 'react'
import { clearDashboardCache, DASHBOARD_TTL, invalidateDashboard } from '../services/dashboardCache'
import api from '../services/api'
import DashboardPage from './DashboardPage'
import { saveSelectedPortfolioId, clearSelectedPortfolioId } from '../services/selectedPortfolio'

// Only chart layout is replaced; the page, HTTP services and state transitions are real.
vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    LineChart: ({ data }: { data: unknown }) => <pre data-testid="chart">{JSON.stringify(data)}</pre>,
    CartesianGrid: () => null, Line: () => null, Legend: () => null,
    Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}))

const portfolio = { id: 1, name: 'Principal', description: '', createdAt: '2026-09-20' }
const transaction = { id: 1, portfolioId: 1, assetId: 1, quantity: 100, type: 'BUY', transactionDate: '2026-09-20' }
const position = { assetId: 1, assetTicker: 'ITUB4', quantity: 100, averagePrice: 10, totalCost: 1000,
    currentPrice: 10, currentValue: 1000, profitLoss: 0, profitabilityPercent: 0 }
const recent = new Date()
recent.setDate(recent.getDate() - 1)
const recentIso = `${recent.getFullYear()}-${String(recent.getMonth() + 1).padStart(2, '0')}-${String(recent.getDate()).padStart(2, '0')}`
const point = { date: recentIso, dailyReturn: 0, cumulativeReturn: 0 }
const comparison = { date: recentIso, portfolioReturn: 0, cdiReturn: null, ibovReturn: 0 }
let populated: boolean
let override: (url: string, config?: AxiosRequestConfig) => unknown
const unchanged = Symbol('default response')

function httpError(status?: number, data: unknown = {}) {
    return { isAxiosError: true, response: status ? { status, data } : undefined }
}

beforeEach(() => {
    populated = false
    override = () => unchanged
    vi.spyOn(api, 'get').mockImplementation(async (url: string, config?: AxiosRequestConfig) => {
        const replaced = await override(url, config)
        if (replaced !== unchanged) return { data: replaced } as AxiosResponse
        const id = Number(url.match(/portfolios?\/(\d+)/)?.[1] ?? 1)
        let data: unknown
        if (url === '/market/ticker') data = { items: [], fetchedAt: recentIso }
        else if (url === '/portfolios') data = [portfolio]
        else if (url.startsWith('/transactions/portfolio/')) data = populated ? [{ ...transaction, portfolioId: id }] : []
        else if (url.endsWith('/positions') || url.endsWith('/positions/valuations')) data = populated ? [position] : []
        else if (url.endsWith('/incomes') || url.includes('/incomes/portfolio/')) data = []
        else if (url.startsWith('/expected-incomes/portfolio/')) data = []
        else if (url.endsWith('/realized-results')) data = []
        else if (url.endsWith('/returns')) data = { portfolioId: id, startDate: '2026-09-20', endDate: '2026-09-21', totalReturn: populated ? 0 : null, points: populated ? [point] : [] }
        else if (url.endsWith('/history')) data = { portfolioId: id, period: config?.params.period, startDate: '2026-09-20', endDate: '2026-09-21', granularity: 'DAILY', points: populated ? [{ date: recentIso, value: 1000 }] : [] }
        else if (url.endsWith('/benchmark-comparison')) data = populated ? [comparison] : []
        else throw new Error('Unexpected request: ' + url)
        return { data } as AxiosResponse
    })
})

afterEach(() => { cleanup(); vi.restoreAllMocks() })
const open = () => render(<MemoryRouter><DashboardPage /></MemoryRouter>)
const card = (label: string) => screen.getByText(label, { exact: true }).closest('article')!
const ready = async () => {
    await screen.findByText('Patrimônio atual', { exact: true })
    await waitFor(() => expect(card('Patrimônio atual').textContent).not.toContain('Carregando...'))
}

describe('IM-074: atualização do Dashboard', () => {
    beforeEach(() => {
        localStorage.setItem('token', 'synthetic')
        populated = true
    })
    afterEach(() => {
        clearDashboardCache()
        clearSelectedPortfolioId()
        localStorage.removeItem('token')
    })

    it('não consulta novamente ao alternar foco, visibilidade e página com rentabilidade incompleta', async () => {
        override = url => {
            if (url.endsWith('/returns/by-class')) return []
            if (url.endsWith('/returns')) return { portfolioId: 1, startDate: '2026-09-01', endDate: '2026-09-12',
                incomplete: true, totalReturn: 0, points: [{ ...point, date: '2026-09-12' }] }
            return unchanged
        }
        const mount = () => render(<StrictMode><MemoryRouter><DashboardPage /></MemoryRouter></StrictMode>)
        const first = mount()
        await ready()
        const calls = () => vi.mocked(api.get).mock.calls.map(([url]) => url)
            .filter(url => !url.startsWith('/permissions/') && url !== '/market/ticker')
        await waitFor(() => expect(calls()).toContain('/portfolios/1/returns/by-class'))
        expect(calls()).toHaveLength(13)
        const now = Date.now()
        vi.spyOn(Date, 'now').mockReturnValue(now + 30_000)
        await act(async () => {
            for (let i = 0; i < 5; i++) {
                fireEvent.focus(window)
                fireEvent(document, new Event('visibilitychange'))
            }
        })
        first.unmount()
        mount()
        await ready()
        expect(calls()).toHaveLength(13)
        expect(card('Custo investido').textContent).toContain('1.000,00')
    })

    it('mantém indicadores e gráficos durante atualização vencida e reage somente à carteira afetada', async () => {
        let finish!: (value: unknown) => void
        let slow = false
        override = url => {
            if (url.endsWith('/returns/by-class')) return []
            if (slow && url.endsWith('/positions/valuations')) return new Promise(resolve => { finish = resolve })
            return unchanged
        }
        open()
        await ready()
        await screen.findByText('Distribuição por classe')
        const charts = screen.getAllByTestId('chart')
        const valuations = () => vi.mocked(api.get).mock.calls.filter(([url]) => url.endsWith('/positions/valuations')).length
        await act(async () => invalidateDashboard(2))
        expect(valuations()).toBe(1)
        slow = true
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DASHBOARD_TTL + 1)
        await act(async () => {
            fireEvent.focus(window)
            fireEvent(document, new Event('visibilitychange'))
        })
        expect(valuations()).toBe(2)
        expect(charts.every(chart => chart.isConnected)).toBe(true)
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
        slow = false
        await act(async () => finish([{ ...position, currentPrice: 12, currentValue: 1200 }]))
        await waitFor(() => expect(card('Patrimônio atual').textContent).toContain('1.200,00'))
        await act(async () => invalidateDashboard(1))
        expect(valuations()).toBe(3)
    })
})

describe('IM-045: Dashboard da carteira importada', () => {
    it('places the market strip after the heading and before portfolio indicators', async () => {
        open()
        await ready()
        const ticker = screen.getByRole('region', { name: 'Cotações de mercado' })
        expect(screen.getByText('Visão geral dos seus investimentos.').compareDocumentPosition(ticker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(ticker.compareDocumentPosition(screen.getByRole('region', { name: 'Indicadores da carteira' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
    it('seleciona a carteira importada e carrega somente os seus indicadores', async () => {
        saveSelectedPortfolioId(6)
        try {
            override = url => {
                if (url === '/portfolios') return [portfolio, { ...portfolio, id: 6, name: 'Carteira B3 importada' }]
                if (url.endsWith('/positions/valuations')) {
                    return [{ ...position, assetTicker: 'PETR4', quantity: 5, totalCost: 300,
                        averagePrice: 60, currentPrice: 70, currentValue: 350,
                        profitLoss: 50, profitabilityPercent: 16.67 }]
                }
                return unchanged
            }
            open()
            await waitFor(() => expect(screen.getByRole('button', { name: 'Carteira' }).textContent)
                .toContain('Carteira B3 importada'))
            await waitFor(() => expect(card('Patrimônio atual').textContent).toContain('350,00'))
            expect(card('Patrimônio atual').textContent).not.toContain('1.000,00')
            expect(vi.mocked(api.get).mock.calls.some(([url]) => String(url).includes('/portfolios/6/'))).toBe(true)
            expect(vi.mocked(api.get).mock.calls.some(([url]) => String(url).includes('/portfolios/1/'))).toBe(false)
        } finally {
            clearSelectedPortfolioId()
        }
    })
})

describe('IM-063: coherent return cards', () => {
    it('recovers the 1M card only from a complete confirmed 1M comparison series', async () => {
        populated = true
        const today = new Date()
        const start = new Date(today.getFullYear(), today.getMonth() - 1, 1)
        start.setDate(Math.min(today.getDate(), new Date(today.getFullYear(), today.getMonth(), 0).getDate()))
        const startIso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
        override = (url, config) => {
            if (url.endsWith('/returns') && config?.params?.period === 'ONE_MONTH') throw httpError(502)
            if (url.endsWith('/benchmark-comparison')) return [
                { date: startIso, portfolioReturn: 0, originalPortfolioReturn: 0.02, cdiReturn: null, ibovReturn: null },
                { date: recentIso, portfolioReturn: 0.0830434144, originalPortfolioReturn: 0.1047042827, cdiReturn: null, ibovReturn: null },
            ]
            return unchanged
        }
        open()
        await ready()
        await waitFor(() => expect(card('Último mês').textContent).toContain('+10,47%'))
        expect(card('Último mês').textContent).toContain('Confirmada pela série da carteira')
        expect(screen.queryByText(/Rentabilidade no mês:.*Dados de mercado temporariamente indisponíveis/)).toBeNull()
    })

    it.each([
        ['AVAILABLE', 'AVAILABLE'], ['AVAILABLE', 'NO_BASE'],
        ['PENDING', 'AVAILABLE'], ['PROVIDER_UNAVAILABLE', 'GAP'],
    ])('keeps the portfolio when CDI is %s and IBOV is %s', async (cdiStatus, ibovStatus) => {
        populated = true
        override = url => url.endsWith('/benchmark-comparison') ? [{
            date: recentIso, portfolioReturn: 0, originalPortfolioReturn: 0.02, portfolioIncomplete: true,
            cdiStatus, ibovStatus, cdiReturn: cdiStatus === 'AVAILABLE' ? 0 : null,
            ibovReturn: ibovStatus === 'AVAILABLE' ? 0 : null,
        }] : unchanged
        open()
        await ready()
        expect(await screen.findByText(/Base de 0,00%/)).toBeTruthy()
        expect(screen.getByText(/Carteira parcial/)).toBeTruthy()
        const section = within(screen.getByRole('heading', { name: 'Rentabilidade ponderada' }).closest('section')!)
        expect(section.getByTestId('chart').textContent).toContain('"portfolioReturnPercent":0')
        expect(Boolean(section.queryByText(/CDI indisponível/))).toBe(cdiStatus !== 'AVAILABLE')
        expect(Boolean(section.queryByText(/IBOV indisponível/))).toBe(ibovStatus !== 'AVAILABLE')
        if (cdiStatus === 'PENDING') expect(section.getByText(/sincronização pendente/)).toBeTruthy()
        if (ibovStatus === 'GAP') expect(section.getByText(/lacuna no histórico/)).toBeTruthy()
    })

    it('does not fabricate 1M from a comparison series starting late', async () => {
        populated = true
        override = (url, config) => {
            if (url.endsWith('/returns') && config?.params?.period === 'ONE_MONTH') throw httpError(502)
            if (url.endsWith('/benchmark-comparison')) return [
                { date: recentIso, portfolioReturn: 0.1047042827, cdiReturn: null, ibovReturn: null },
            ]
            return unchanged
        }
        open()
        await ready()
        await waitFor(() => expect(card('Último mês').textContent).toContain('Indisponível'))
    })
})

describe('Dashboard data availability', () => {
    it('shows incomplete benchmark history without hiding portfolio metrics or inventing returns', async () => {
        populated = true
        override = url => {
            if (url.endsWith('/benchmark-comparison')) throw httpError(503, { error: 'Histórico de benchmark incompleto' })
            return unchanged
        }
        open()
        await ready()
        expect(await within(screen.getByRole('heading', { name: 'Rentabilidade ponderada' }).closest('section')!).findByText('Histórico de CDI ou Ibovespa incompleto no período solicitado. Comparação indisponível.')).toBeTruthy()
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
        expect(within(screen.getByRole('heading', { name: 'Rentabilidade ponderada' }).closest('section')!).queryByTestId('chart')).toBeNull()
    })

    it('keeps unsupported valuation explicit without partial totals or invented returns', async () => {
        populated = true
        const message = 'Cotação e avaliação de mercado indisponíveis para BTC: a classe CRYPTO não possui fonte de preço implementada.'
        override = url => {
            if (['/positions/valuations', '/history', '/returns', '/benchmark-comparison'].some(path => url.endsWith(path))) {
                throw httpError(404, { status: 404, error: 'Cotação não suportada', message })
            }
            return unchanged
        }
        open()
        await ready()
        expect(card('Patrimônio atual').textContent).toContain('Indisponível')
        expect(card('Patrimônio atual').textContent).not.toContain('0,00')
        expect(screen.getAllByRole('alert').some(node => node.textContent?.includes(message))).toBe(true)
        expect(screen.queryAllByTestId('chart')).toHaveLength(0)
        expect(screen.queryByText(/Esta carteira ainda não possui transações/)).toBeNull()
        expect(card('Proventos recebidos').textContent).toContain('0,00')
    })

    it('includes past and today payments but excludes future registered income', async () => {
        populated = true
        override = url => url.includes('/incomes/portfolio/') ? [
            { totalAmount: 10, received: true, paymentDate: '2026-10-30' },
            { totalAmount: 20, received: true, paymentDate: '2026-10-31' },
            { totalAmount: 1000, received: false, paymentDate: '2026-11-01' },
        ] : unchanged
        open()
        await ready()
        await waitFor(() => expect(card('Proventos recebidos').textContent).toContain('30,00'))
        expect(card('Proventos recebidos').textContent).not.toContain('1.030,00')
    })

    it('sums manual and B3 expected incomes for the selected portfolio, excluding received payments', async () => {
        populated = true
        override = url => {
            if (url.includes('/incomes/portfolio/')) return [
                { assetTicker: 'PETR4', type: 'JCP', paymentDate: '2026-11-12', quantity: 100,
                    totalAmount: 100, received: false },
                { assetTicker: 'ITSA4', type: 'JCP', paymentDate: '2026-10-01', quantity: 100,
                    totalAmount: 38, received: true },
            ]
            if (url.includes('/expected-incomes/portfolio/')) return [
                { assetTicker: 'HGLG11', type: 'FII_INCOME', expectedPaymentDate: '2026-11-16', quantity: 54, expectedNetAmount: 63.18 },
                { assetTicker: 'KNRI11', type: 'FII_INCOME', expectedPaymentDate: '2026-11-16', quantity: 47, expectedNetAmount: 51.70 },
            ]
            return unchanged
        }
        open()
        await ready()
        await waitFor(() => expect(card('Proventos previstos').textContent).toContain('214,88'))
        expect(card('Proventos recebidos').textContent).toContain('38,00')
    })

    it('does not count an exact manual/B3 forecast twice and preserves distinct B3 events', async () => {
        populated = true
        override = url => {
            if (url.includes('/incomes/portfolio/')) return [
                { assetTicker: 'HGLG11', type: 'FII_INCOME', paymentDate: '2026-11-16', quantity: 54,
                    totalAmount: 63.18, received: false },
            ]
            if (url.includes('/expected-incomes/portfolio/')) return [
                { assetTicker: 'HGLG11', type: 'FII_INCOME', expectedPaymentDate: '2026-11-16', quantity: 54, expectedNetAmount: 63.18 },
                { assetTicker: 'HGLG11', type: 'FII_INCOME', expectedPaymentDate: '2026-11-16', quantity: 54, expectedNetAmount: 63.18 },
            ]
            return unchanged
        }
        open()
        await ready()
        await waitFor(() => expect(card('Proventos previstos').textContent).toContain('126,36'))
    })

    it('does not report a fictitious zero when manual-income data is unavailable', async () => {
        override = url => {
            if (url.includes('/incomes/portfolio/')) throw httpError(503)
            if (url.includes('/expected-incomes/portfolio/')) return [{
                assetTicker: 'KNRI11', type: 'FII_INCOME', expectedPaymentDate: '2026-11-16',
                quantity: 47, expectedNetAmount: 51.70,
            }]
            return unchanged
        }
        open()
        await ready()
        await waitFor(() => expect(card('Proventos previstos').textContent).toContain('Indisponível'))
    })

    it('shows real zero received when every registered payment is future', async () => {
        populated = true
        override = url => url.includes('/incomes/portfolio/') ? [{ totalAmount: 1000, received: false }] : unchanged
        open()
        await ready()
        await waitFor(() => expect(card('Proventos recebidos').textContent).toContain('0,00'))
        expect(screen.queryAllByRole('alert')).toHaveLength(0)
    })

    it('does not classify missing payment status as future or zero', async () => {
        override = url => url.includes('/incomes/portfolio/') ? [{ totalAmount: 1000 }] : unchanged
        open()
        await ready()
        await waitFor(() => expect(card('Proventos recebidos').textContent).toContain('Indisponível'))
        expect(card('Proventos recebidos').textContent).not.toContain('0,00')
    })

    it('does not turn an income request failure into received zero', async () => {
        override = url => { if (url.includes('/incomes/portfolio/')) throw httpError(500); return unchanged }
        open()
        await ready()
        await waitFor(() => expect(card('Proventos recebidos').textContent).toContain('Indisponível'))
        expect(screen.getAllByRole('alert').some(node => node.textContent?.includes('HTTP 500'))).toBe(true)
    })
    it('renders a newly created empty portfolio without errors or invented returns', async () => {
        open()
        await ready()
        expect(screen.getByText(/Esta carteira ainda não possui transações/)).toBeTruthy()
        expect(screen.queryAllByRole('alert')).toHaveLength(0)
        expect(screen.getAllByText('Sem dados suficientes')).toHaveLength(4)
        expect(card('Patrimônio atual').textContent).toContain('0,00')
        expect(screen.queryByText('+0,00%')).toBeNull()
        expect(screen.getByText('Nenhum histórico disponível.')).toBeTruthy()
    })

    it('distinguishes no portfolios from an empty existing portfolio', async () => {
        override = url => url === '/portfolios' ? [] : unchanged
        open()
        expect(await screen.findByText('Nenhuma carteira encontrada.')).toBeTruthy()
        expect(screen.queryAllByRole('alert')).toHaveLength(0)
        expect(screen.queryByText(/Esta carteira ainda/)).toBeNull()
    })

    it('does not call a portfolio-list failure an empty account', async () => {
        override = url => { if (url === '/portfolios') throw httpError(500); return unchanged }
        open()
        expect((await screen.findByRole('alert')).textContent).toContain('HTTP 500')
        expect(screen.queryByText('Nenhuma carteira encontrada.')).toBeNull()
        expect(screen.queryByText('Patrimônio atual')).toBeNull()
    })

    it('shows actual zero returns and retains null benchmark gaps', async () => {
        populated = true
        open()
        await ready()
        expect(screen.queryByText(/Esta carteira ainda/)).toBeNull()
        expect(screen.queryByText('Sem dados suficientes')).toBeNull()
        expect(screen.getAllByText('+0,00%').length).toBeGreaterThanOrEqual(3)
        const charts = screen.getAllByTestId('chart').map(chart => chart.textContent).join('')
        expect(charts).toContain('"cdiReturnPercent":null')
        expect(charts).toContain('"ibovReturnPercent":0')
        expect(screen.getByText(/CDI indisponível no período/)).toBeTruthy()
        expect(screen.queryAllByRole('alert')).toHaveLength(0)
    })

    it('does not call an initial purchase an empty portfolio or 0% return', async () => {
        override = url => url.startsWith('/transactions/portfolio/') ? [transaction] : unchanged
        open()
        await ready()
        expect(screen.queryByText(/Esta carteira ainda/)).toBeNull()
        expect(screen.getAllByText('Sem dados suficientes').length).toBeGreaterThan(0)
        expect(screen.queryByText('+0,00%')).toBeNull()
    })

    it.each([500, 404, 400, 503, undefined])('preserves other metrics and shows a failed return request (%s)', async status => {
        populated = true
        override = (url, config) => { if (url.endsWith('/returns') && config?.params.period === 'ALL') throw httpError(status); return unchanged }
        open()
        await ready()
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
        expect(screen.getAllByText('+0,00%').length).toBeGreaterThan(0)
        expect(screen.getAllByText('Indisponível').length).toBeGreaterThan(0)
        expect(screen.getAllByRole('alert').map(node => node.textContent).join(' ')).toContain(status ? 'HTTP ' + status : 'conexão ou tempo limite')
        expect(screen.queryByText('Nenhuma rentabilidade mensal disponível.')).toBeNull()
    })

    it('distinguishes explicit missing quotes from generic HTTP failures', async () => {
        populated = true
        override = url => { if (url.endsWith('/positions/valuations')) throw httpError(404, { status: 404, error: 'Cotação indisponível' }); return unchanged }
        open()
        await ready()
        expect(card('Patrimônio atual').textContent).toContain('Indisponível')
        expect(card('Patrimônio atual').textContent).not.toContain('0,00')
        expect(screen.getAllByRole('alert').some(node => node.textContent?.includes('Cotação indisponível'))).toBe(true)
        expect(screen.queryByText('Nenhuma posição encontrada.')).toBeNull()
        expect(screen.getAllByText('+0,00%').length).toBeGreaterThan(0)
    })

    it.each([null, {}, { portfolioId: 1, startDate: '2026-09-20', endDate: '2026-09-21', totalReturn: null, points: [point] }])('rejects malformed successful return payloads', async invalid => {
        populated = true
        override = (url, config) => url.endsWith('/returns') && config?.params.period === 'ALL' ? invalid : unchanged
        open()
        await ready()
        expect(screen.getAllByRole('alert').some(node => node.textContent?.includes('Resposta inválida'))).toBe(true)
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
        expect(screen.queryByText('Nenhuma rentabilidade mensal disponível.')).toBeNull()
    })

    it.each([401, 403])('keeps authorization failures visible without empty/zero metrics (%s)', async status => {
        override = url => { if (url.endsWith('/returns')) throw httpError(status); return unchanged }
        open()
        await screen.findByRole('alert')
        expect(screen.queryByText('Patrimônio atual')).toBeNull()
        expect(screen.queryByText(/Esta carteira ainda/)).toBeNull()
        expect(screen.queryByText('+0,00%')).toBeNull()
    })

    it('does not infer an empty portfolio when transactions fail to load', async () => {
        override = url => { if (url.startsWith('/transactions/portfolio/')) throw httpError(500); return unchanged }
        open()
        await ready()
        expect(screen.queryByText(/Esta carteira ainda/)).toBeNull()
        expect(screen.getByRole('alert').textContent).toContain('Transações:')
    })

    it('clears the old comparison when changing periods fails', async () => {
        populated = true
        override = (url, config) => { if (url.endsWith('/benchmark-comparison') && config?.params.period === 'THREE_MONTHS') throw httpError(500); return unchanged }
        open()
        await ready()
        const section = screen.getByRole('heading', { name: 'Rentabilidade ponderada' }).closest('section')!
        expect(within(section).getByTestId('chart')).toBeTruthy()
        fireEvent.click(within(section).getByRole('button', { name: '3M' }))
        await waitFor(() => expect(within(section).queryByTestId('chart')).toBeNull())
        expect((await within(section).findByRole('alert')).textContent).toContain('HTTP 500')
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
    })

    it('clears values when switching from a populated portfolio to an empty one', async () => {
        populated = true
        override = url => url === '/portfolios' ? [portfolio, { ...portfolio, id: 2, name: 'Nova' }] : unchanged
        open()
        await ready()
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
        populated = false
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        fireEvent.click(screen.getByRole('button', { name: 'Selecionar Nova' }))
        await screen.findByText(/Esta carteira ainda não possui transações/)
        expect(card('Patrimônio atual').textContent).toContain('0,00')
        expect(screen.queryByText('+0,00%')).toBeNull()
        expect(screen.queryAllByRole('alert')).toHaveLength(0)
    })

    it('renders available data while benchmark remains pending, then shows its technical error', async () => {
        populated = true
        let rejectComparison!: (reason: unknown) => void
        const pending = new Promise((_resolve, reject) => { rejectComparison = reject })
        override = url => url.endsWith('/benchmark-comparison') ? pending : unchanged
        open()
        await ready()
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
        expect(screen.getByText('Carregando rentabilidade...')).toBeTruthy()
        const comparisonSection = screen.getByRole('heading', { name: 'Rentabilidade ponderada' }).closest('section')!
        expect((within(comparisonSection).getByRole('button', { name: '3M' }) as HTMLButtonElement).disabled).toBe(true)
        expect((screen.getByRole('button', { name: 'Carteira' }) as HTMLButtonElement).disabled).toBe(false)
        expect(screen.queryByText('Carregando dados da carteira...')).toBeNull()
        await act(async () => rejectComparison(httpError(500)))
        expect(screen.getAllByRole('alert').some(node => node.textContent?.includes('HTTP 500'))).toBe(true)
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
    })

    it('does not display a pending position as zero or as an empty portfolio', async () => {
        populated = true
        let resolvePositions!: (value: unknown) => void
        const pending = new Promise(resolve => { resolvePositions = resolve })
        override = url => url.endsWith('/positions/valuations') ? pending : unchanged
        open()
        await screen.findByText('Patrimônio atual', { exact: true })
        await waitFor(() => expect(card('Proventos recebidos').textContent).toContain('0,00'))
        expect(card('Patrimônio atual').textContent).toContain('Carregando...')
        expect(card('Custo investido').textContent).toContain('1.000,00')
        expect(card('Patrimônio atual').textContent).not.toContain('0,00')
        expect(screen.queryByText(/Esta carteira ainda/)).toBeNull()
        await act(async () => resolvePositions([position]))
        expect(card('Patrimônio atual').textContent).toContain('1.000,00')
    })

    it('ignores delayed costs and prices after a portfolio switch and correlates each opening separately', async () => {
        populated = true
        let release!: (data: unknown) => void
        const delayed = new Promise(resolve => { release = resolve })
        override = url => {
            if (url === '/portfolios') return [portfolio, { ...portfolio, id: 2, name: 'Nova' }]
            if (url.startsWith('/portfolios/1/positions')) return delayed
            if (url === '/portfolios/2/positions/valuations') throw httpError(503)
            if (url === '/portfolios/2/positions') return [{ ...position, totalCost: 321 }, { ...position, quantity: 0 }]
            return unchanged
        }
        open()
        await waitFor(() => expect(card('Custo investido').textContent).toContain('Carregando'))
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        fireEvent.click(screen.getByRole('button', { name: 'Selecionar Nova' }))
        await waitFor(() => expect(card('Custo investido').textContent).toContain('321,00'))
        await act(async () => release([position]))
        expect(card('Custo investido').textContent).toContain('321,00')
        expect(card('Patrimônio atual').textContent).toContain('Indisponível')
        const traces = (id: number) => new Set(vi.mocked(api.get).mock.calls
            .filter(([url]) => url.startsWith('/portfolios/' + id + '/') && /positions|returns|history|benchmark-comparison/.test(url))
            .map(([, config]) => config?.headers?.['X-Dashboard-Trace']))
        expect(traces(1).size).toBe(1)
        expect(traces(1).has(undefined)).toBe(false)
        expect(traces(2)).not.toEqual(traces(1))
    })

    it('compara as duas avaliações preservando a base datada e as duas fontes', async () => {
        populated = true
        override = url => url.endsWith('/positions/valuations') ? [{
            ...position, assetType: 'ETF', assetTicker: 'IVVB11', quoteStatus: 'STALE',
            valuationMethod: 'MARKET', valuationStatus: 'AVAILABLE', source: 'B3 COTAHIST', sessionDate: '2026-11-13',
            indicative: { source: 'Brapi pública', unitPrice: 10.12, value: 1012, fetchedAt: '2026-12-24T13:00:00Z' },
        }] : unchanged
        open()
        await screen.findByText('Patrimônio indicativo')
        const comparison = card('Patrimônio indicativo')
        fireEvent.click(comparison.querySelector('summary')!)
        expect(card('Último patrimônio avaliado').textContent).toContain('1.000,00')
        expect(comparison.textContent).toContain('1.012,00')
        expect(comparison.textContent).toMatch(/Diferença indicativa.\D+12,00/)
        expect(comparison.textContent).toContain('B3 COTAHIST · Pregão de 13/11/2026')
        expect(comparison.textContent).toMatch(/Brapi pública.*Coleta em 24.12.2026/)
    })

    it.each([true, false])('compara quatro ETFs e exige cobertura de todas as posições (completa = %s)', async complete => {
        populated = true
        const etfs = ['BITH11', 'HASH11', 'IVVB11', 'WRLD11'].map((assetTicker, index) => ({
            ...position, assetId: index + 1, assetTicker, assetType: 'ETF', valuationMethod: 'MARKET',
            valuationStatus: 'AVAILABLE', quoteStatus: 'STALE', source: 'B3 COTAHIST', sessionDate: '2026-11-13',
            indicative: { source: 'Brapi pública', unitPrice: 11 + index, value: 1100 + index * 100,
                fetchedAt: '2026-12-24T15:00:00Z' },
        }))
        override = url => url.endsWith('/positions/valuations') ? (complete ? etfs : [...etfs, {
            ...position, assetId: 5, assetTicker: 'FALT11', assetType: 'ETF', valuationMethod: 'MARKET',
            valuationStatus: 'UNAVAILABLE', quoteStatus: 'UNAVAILABLE', currentValue: null, currentPrice: null,
            profitLoss: null, profitabilityPercent: null, reason: 'Sem preço confirmado nas fontes disponíveis.',
        }]) : unchanged
        open()
        await screen.findByText('Patrimônio indicativo')
        const comparison = card('Patrimônio indicativo')
        const summary = comparison.querySelector('summary')!
        fireEvent.click(summary)
        expect(summary.textContent).toContain('4 referências indicativas')
        expect(comparison.textContent).toContain('Ativos defasados4')
        for (const { assetTicker } of etfs) {
            const row = within(comparison).getByText(assetTicker).closest('li')!
            expect(row.textContent).toContain('Defasada · B3 COTAHIST · Pregão de 13/11/2026')
            expect(row.textContent).toMatch(/Brapi pública.*Data do fechamento não informada.*Coleta em 24.12.2026.*12:00:00 \(Brasília\)/)
        }
        if (complete) {
            expect(card('Último patrimônio avaliado').textContent).toContain('4.000,00')
            expect(summary.textContent).toContain('5.000,00')
            expect(comparison.textContent).toMatch(/Diferença indicativa.\D+1\.000,00/)
        } else {
            expect(summary.textContent).toContain('Avaliação incompleta')
            expect(summary.textContent).not.toContain('5.000,00')
            expect(comparison.textContent).toContain('Diferença indicativaIndisponível')
        }
    })

    it('identifica o preço indicativo e separa a coleta do fechamento', async () => {
        populated = true
        override = url => url.endsWith('/positions/valuations') ? [{ ...position, assetType: 'ETF', assetTicker: 'IVVB11',
            valuationMethod: 'MARKET', valuationStatus: 'AVAILABLE', source: 'Brapi pública', sessionDate: null,
            fetchedAt: '2026-12-24T13:00:00Z' }] : unchanged
        open()
        await screen.findByText('Patrimônio indicativo')
        expect(card('Patrimônio indicativo').textContent).toContain('Data do fechamento não informada para IVVB11')
        fireEvent.click(screen.getByRole('button', { name: 'Expandir todas' }))
        expect(await screen.findByText(/Brapi pública.*Coleta em 24.12.2026/)).toBeTruthy()
        expect(screen.queryByText(/Pregão de 24.12.2026/)).toBeNull()
    })

    it('mostra o percentual parcial confirmado nos três cartões, com detalhe do corte', async () => {
        populated = true
        override = url => url.endsWith('/returns') ? {
            portfolioId: 1, startDate: '2026-11-29', endDate: '2026-12-23', status: 'PARTIAL',
            requested: { startDate: '2026-11-29', endDate: '2026-12-29' },
            interruption: { date: '2026-12-28', ticker: 'ALFA3', reason: 'SESSION_MISSING' },
            incomplete: true, totalReturn: -0.0123, points: [{ ...point, date: '2026-12-23', dailyReturn: -0.0123 }]
        } : unchanged
        open()
        await ready()
        for (const label of ['Rentabilidade total', 'Últimos 12 meses', 'Último mês']) {
            const metric = card(label)
            expect(metric.textContent).toContain('-1,23%')
            fireEvent.click(within(metric).getByText('Parcial até 23/12/2026'))
            expect(metric.textContent).toContain('ALFA3 · Pregão sem cobertura em 28/12/2026')
            expect(metric.textContent).toContain('Solicitado de 29/11/2026 a 29/12/2026')
            expect(metric.textContent).toContain('Calculado de 29/11/2026 a 23/12/2026')
        }
    })

    it('suspende os cartões e o mês com lacuna sem apagar o custo', async () => {
        populated = true
        override = url => url.endsWith('/returns') ? { portfolioId: 1, startDate: '2026-09-01', endDate: '2026-09-12',
            incomplete: true, totalReturn: 0.56, points: [{ ...point, date: '2026-09-12', dailyReturn: 0.56 }] } : unchanged
        open()
        await ready()
        expect(card('Último mês').textContent).toContain('Intervalo confirmado de 01/09/2026 a 12/09/2026')
        expect(card('Últimos 12 meses').textContent).not.toContain('56,00%')
        expect(card('Custo investido').textContent).toContain('1.000,00')
        expect(screen.getByText(/O mês incompleto foi omitido/)).toBeTruthy()
    })

    it('descarta respostas de avaliação após sair do Dashboard', async () => {
        let finish!: (rows: unknown[]) => void
        populated = true
        override = url => url.endsWith('/positions/valuations') ? new Promise(resolve => { finish = resolve }) : unchanged
        const view = open()
        await waitFor(() => expect(card('Custo investido').textContent).toContain('1.000,00'))
        view.unmount()
        await act(async () => { finish([{ ...position, assetTicker: 'SECRET11' }]) })
        expect(document.body.textContent).not.toContain('SECRET11')
    })

    it('labels the last dated price instead of presenting a stale valuation as current', async () => {
        populated = true
        override = url => url.endsWith('/positions/valuations') ? [{ ...position, source: 'Brapi',
            referenceTime: '2026-01-05T16:00:00Z', reason: 'Cotação defasada.' }] : unchanged
        open()
        await screen.findByText('Último patrimônio avaliado')
        expect(card('Último patrimônio avaliado').textContent).toContain('05/01/2026')
        expect(card('Último patrimônio avaliado').textContent).toContain('defasadas')
    })

    it('ignores a late response belonging to the previous portfolio', async () => {
        populated = true
        let resolveComparison!: (value: unknown) => void
        const pending = new Promise(resolve => { resolveComparison = resolve })
        override = url => {
            if (url === '/portfolios') return [portfolio, { ...portfolio, id: 2, name: 'Nova' }]
            if (url === '/portfolios/1/benchmark-comparison') return pending
            return unchanged
        }
        open()
        await ready()
        populated = false
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        fireEvent.click(screen.getByRole('button', { name: 'Selecionar Nova' }))
        await screen.findByText(/Esta carteira ainda não possui transações/)
        await act(async () => resolveComparison([comparison]))
        expect(screen.queryAllByTestId('chart')).toHaveLength(0)
        expect(screen.queryByText('+0,00%')).toBeNull()
        expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Nova')
    })
    it('IM-033: descarta resposta atrasada de período ao trocar de carteira', async () => {
        populated = true
        let resolveOld!: (value: unknown) => void
        const pending = new Promise(resolve => { resolveOld = resolve })
        override = (url, config) => {
            if (url === '/portfolios') return [portfolio, { ...portfolio, id: 2, name: 'Nova' }]
            if (url === '/portfolios/1/benchmark-comparison' && config?.params.period === 'THREE_MONTHS') return pending
            return unchanged
        }
        open()
        await ready()
        const section = screen.getByRole('heading', { name: 'Rentabilidade ponderada' }).closest('section')!
        fireEvent.click(within(section).getByRole('button', { name: '3M' }))
        await waitFor(() => expect((within(section).getByRole('button', { name: '3M' }) as HTMLButtonElement).disabled).toBe(true))
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        fireEvent.click(screen.getByRole('button', { name: 'Selecionar Nova' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Nova'))
        await waitFor(() => expect(within(section).getByTestId('chart')).toBeTruthy())
        const comparisonForNova = within(section).getByTestId('chart').textContent
        await act(async () => resolveOld([{ ...comparison, portfolioReturn: 0.75 }]))
        expect(within(section).getByTestId('chart').textContent).toBe(comparisonForNova)
        expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Nova')
        expect(within(section).queryByRole('alert')).toBeNull()
    })
    it('IM-033: ignora histórico atrasado após trocar a carteira', async () => {
        populated = true
        let resolveOld!: (value: unknown) => void
        const pending = new Promise(resolve => { resolveOld = resolve })
        override = (url, config) => {
            if (url === '/portfolios') return [portfolio, { ...portfolio, id: 2, name: 'Nova' }]
            if (url === '/portfolios/1/history' && config?.params.period === 'THREE_MONTHS') return pending
            return unchanged
        }
        open()
        await ready()
        const section = screen.getByRole('heading', { name: 'Evolução patrimonial' }).closest('section')!
        fireEvent.click(within(section).getByRole('button', { name: '3M' }))
        await waitFor(() => expect((within(section).getByRole('button', { name: '3M' }) as HTMLButtonElement).disabled).toBe(true))
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        fireEvent.click(screen.getByRole('button', { name: 'Selecionar Nova' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Nova'))
        await waitFor(() => expect(within(section).getByTestId('chart')).toBeTruthy())
        const currentChart = within(section).getByTestId('chart').textContent
        await act(async () => resolveOld({
            portfolioId: 1, period: 'THREE_MONTHS', startDate: '2026-09-20',
            endDate: '2026-09-21', granularity: 'DAILY',
            points: [{ date: '2026-09-21', value: 999999 }],
        }))
        expect(within(section).getByTestId('chart').textContent).toBe(currentChart)
    })
})


it('preserves valid valuation and full accounting without treating missing SOL as zero', async () => {
    populated = true
    override = url => url.endsWith('/positions/valuations') ? [position, {
        ...position, assetId: 2, assetTicker: 'SOL', totalCost: 500,
        currentPrice: null, currentValue: null, profitLoss: null, profitabilityPercent: null,
        valuationStatus: 'UNAVAILABLE', reason: 'Criptomoeda sem suporte de avaliação',
    }] : unchanged
    open()
    await screen.findByText('Patrimônio parcialmente avaliado', { exact: true })
    expect(card('Patrimônio parcialmente avaliado').textContent).toContain('1.000,00')
    expect(card('Custo investido').textContent).toContain('1.500,00')
    expect(card('Resultado não realizado').textContent).toContain('0,00')
    expect(card('Resultado não realizado').textContent).not.toContain('500,00')
    fireEvent.click(screen.getByRole('button', { name: 'Expandir todas' }))
    expect(await screen.findByText('Criptomoeda sem suporte de avaliação')).toBeTruthy()
})

it('labels mixed CDI availability accurately and keeps gaps in chart data', async () => {
    populated = true
    override = url => url.endsWith('/benchmark-comparison') ? [comparison, { ...comparison, date: new Date().toLocaleDateString('en-CA'), cdiReturn: 0.001 }] : unchanged
    open()
    await ready()
    expect(screen.getByText(/CDI parcialmente disponível/)).toBeTruthy()
    expect(screen.queryByText(/CDI indisponível no período/)).toBeNull()
    const charts = screen.getAllByTestId('chart').map(p => p.textContent).join('')
    expect(charts).toContain('"cdiReturnPercent":null')
    expect(charts).toContain('"cdiReturnPercent":0.1')
})

describe('IM-051: gerenciamento pelo seletor do Dashboard', () => {
    it('cria e seleciona uma carteira no proprio Dashboard', async () => {
        const create = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 8, name: 'Reserva', description: '' } })
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        fireEvent.click(screen.getByRole('button', { name: '+ Criar nova carteira' }))
        fireEvent.change(screen.getByLabelText('Nome da nova carteira'), { target: { value: ' Reserva ' } })
        fireEvent.change(screen.getByLabelText('Descrição (opcional)'), { target: { value: ' Longo prazo ' } })
        fireEvent.click(screen.getByRole('button', { name: 'Criar e selecionar' }))
        await waitFor(() => expect(create).toHaveBeenCalledWith('/portfolios', { name: 'Reserva', description: 'Longo prazo' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Reserva'))
        expect(screen.getByText('Carteira criada e selecionada.')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        expect(screen.getByRole('button', { name: 'Selecionar Reserva' })).toBeTruthy()
    })

    it('renomeia a carteira selecionada sem alterar sua identificacao', async () => {
        const rename = vi.spyOn(api, 'put').mockResolvedValue({ data: { ...portfolio, name: 'Nova' } })
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Ações da carteira selecionada' }))
        fireEvent.click(screen.getByRole('button', { name: 'Renomear carteira selecionada' }))
        fireEvent.change(screen.getByLabelText('Novo nome da carteira'), { target: { value: ' Nova ' } })
        fireEvent.click(screen.getByRole('button', { name: 'Salvar nome' }))
        await waitFor(() => expect(rename).toHaveBeenCalledWith('/portfolios/1/name', { name: 'Nova' }))
        expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Nova')
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        expect(screen.getByRole('button', { name: 'Selecionar Nova' })).toBeTruthy()
    })
})


describe('IM-053: UX do gerenciamento de carteiras', () => {
    it('mantém a lista de seleção livre das ações de gerenciamento', async () => {
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Carteira' }))
        const menu = screen.getByLabelText('Carteiras disponíveis')
        expect(menu.querySelectorAll('button').length).toBe(2)
        expect(screen.queryByRole('button', { name: 'Excluir carteira selecionada' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Selecionar Principal' })).toBeTruthy()
    })

    it('abre a confirmação fora da lista rolável', async () => {
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Ações da carteira selecionada' }))
        fireEvent.click(screen.getByRole('button', { name: 'Excluir carteira selecionada' }))
        const dialog = screen.getByRole('dialog', { name: 'Confirmar exclusão de carteira' })
        expect(dialog.textContent).toContain('Excluir carteira definitivamente?')
        expect(screen.queryByLabelText('Carteiras disponíveis')).toBeNull()
    })
})

describe('IM-053: exclusão segura de carteiras', () => {
    it('exige confirmação pelo nome exato antes de excluir', async () => {
        const remove = vi.spyOn(api, 'delete').mockResolvedValue({ status: 204 })
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Ações da carteira selecionada' }))
        fireEvent.click(screen.getByRole('button', { name: 'Excluir carteira selecionada' }))
        const confirm = screen.getByRole('button', { name: 'Excluir definitivamente' }) as HTMLButtonElement
        expect(confirm.disabled).toBe(true)
        fireEvent.change(screen.getByLabelText('Digite o nome exato da carteira para confirmar'), { target: { value: 'Outra' } })
        expect(confirm.disabled).toBe(true)
        expect(remove).not.toHaveBeenCalled()
        fireEvent.change(screen.getByLabelText('Digite o nome exato da carteira para confirmar'), { target: { value: 'Principal' } })
        expect(confirm.disabled).toBe(false)
        fireEvent.click(confirm)
        await waitFor(() => expect(remove).toHaveBeenCalledWith('/portfolios/1'))
        await screen.findByText('Nenhuma carteira encontrada.')
        expect(screen.queryByRole('button', { name: 'Selecionar Principal' })).toBeNull()
    })

    it('cancelamento não executa exclusão', async () => {
        const remove = vi.spyOn(api, 'delete')
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Ações da carteira selecionada' }))
        fireEvent.click(screen.getByRole('button', { name: 'Excluir carteira selecionada' }))
        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
        expect(screen.queryByRole('button', { name: 'Excluir definitivamente' })).toBeNull()
        expect(remove).not.toHaveBeenCalled()
    })

    it('falha no DELETE mantém a carteira disponível', async () => {
        vi.spyOn(api, 'delete').mockRejectedValue(new Error('falha'))
        open()
        await ready()
        fireEvent.click(screen.getByRole('button', { name: 'Ações da carteira selecionada' }))
        fireEvent.click(screen.getByRole('button', { name: 'Excluir carteira selecionada' }))
        fireEvent.change(screen.getByLabelText('Digite o nome exato da carteira para confirmar'), { target: { value: 'Principal' } })
        fireEvent.click(screen.getByRole('button', { name: 'Excluir definitivamente' }))
        expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Não foi possível excluir a carteira. Nenhum dado foi removido da interface.')
        expect(screen.getByRole('button', { name: 'Carteira' }).textContent).toContain('Principal')
    })
})
