import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearDashboardCache, dashboardRead, DASHBOARD_TTL, invalidateDashboard } from './dashboardCache'
import { afterDashboardWrite } from './dashboardMutations'
import { notifyArchiveChange } from './archiveChange'
import { clearSession } from './session'
import { findDashboardHistory } from './dashboardService'
import { getMarketTicker } from './marketTickerService'
import api from './api'
import type { AxiosResponse } from 'axios'

beforeEach(() => { localStorage.setItem('token', 'synthetic-a') })
afterEach(() => { clearSession(); vi.restoreAllMocks(); vi.useRealTimers() })

it('compartilha consultas em andamento e válidas, separa carteira, período, intervalo e sessão', async () => {
    vi.useFakeTimers()
    const load = vi.fn(async () => 0)
    const read = (id = 1, period = 'ALL') => dashboardRead(id, 'returns', load, period)
    const pending = read()
    expect(read()).toBe(pending)
    expect(await pending).toBe(0)
    await read()
    await read(2)
    await read(1, 'ONE_MONTH')
    expect(load).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(DASHBOARD_TTL + 1)
    await read()
    localStorage.setItem('token', 'synthetic-b')
    await read()
    expect(load).toHaveBeenCalledTimes(5)
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: {
        portfolioId: 1, period: 'CUSTOM', startDate: '2026-01-01', endDate: '2026-04-01', granularity: 'DAILY', points: [],
    } } as AxiosResponse)
    await findDashboardHistory(1, 'CUSTOM', '2026-01-01', '2026-04-01', 'one')
    await findDashboardHistory(1, 'CUSTOM', '2026-01-01', '2026-04-01', 'two')
    await findDashboardHistory(1, 'CUSTOM', '2026-02-01', '2026-04-01')
    expect(get).toHaveBeenCalledTimes(2)
})

it('descarta respostas antigas e falhas sem apagar a consulta que as substituiu', async () => {
    let resolve!: (value: string) => void
    const first = dashboardRead(1, 'positions', () => new Promise<string>(done => { resolve = done }))
    invalidateDashboard(1)
    const load = vi.fn(async () => 'novo')
    await dashboardRead(1, 'positions', load)
    resolve('antigo')
    await expect(first).rejects.toThrow('substituída')
    expect(await dashboardRead(1, 'positions', load)).toBe('novo')
    expect(load).toHaveBeenCalledTimes(1)
    await expect(dashboardRead(2, 'positions', async () => { throw Error('offline') })).rejects.toThrow('offline')
    expect(await dashboardRead(2, 'positions', load)).toBe('novo')
})

it('descarta dados da sessão anterior, inclusive leituras em trânsito e Mercado, no logout', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { items: [] } } as AxiosResponse)
    await getMarketTicker()
    await dashboardRead(1, 'accounting', async () => 'anterior')
    const previous = dashboardRead(1, 'positions', async () => 'anterior')
    clearSession()
    localStorage.setItem('token', 'synthetic-b')
    await expect(previous).rejects.toThrow('substituída')
    expect(await dashboardRead(1, 'accounting', async () => 'atual')).toBe('atual')
    await getMarketTicker()
    expect(get).toHaveBeenCalledTimes(2)
})

it.each([
    ['/transactions/purchases', 'post', 'json'],
    ['/transactions/redemptions', 'post', 'json'],
    ['/transactions', 'post', 'json'],
    ['/incomes', 'post', 'json'],
    ['/api/imports/b3/commit-partial', 'post', 'params'],
    ['/api/imports/b3/incomes/commit', 'post', 'form'],
    ['/api/imports/b3/expected-incomes/commit?portfolioId=1', 'post', 'query'],
    ['/api/imports/b3/rejected-attempts/5/commit', 'post', 'params'],
    ['/portfolios/1/corporate-events/confirm', 'post', 'path'],
    ['/portfolios/1/corporate-events/5/reverse', 'post', 'path'],
    ['/portfolios/1/assets/43/valuation-contract', 'put', 'path'],
])('invalida apenas a carteira afetada por %s', async (url, method, source) => {
    const load = vi.fn(async () => 1)
    const read = (id: number) => dashboardRead(id, 'classes', load, 'ALL')
    await Promise.all([read(1), read(2)])
    const form = new FormData()
    form.append('portfolioId', '1')
    afterDashboardWrite({ url, method, params: source === 'params' ? { portfolioId: 1 } : undefined,
        data: source === 'form' ? form : source === 'json' ? '{"portfolioId":1}' : undefined }, {})
    await read(2)
    expect(load).toHaveBeenCalledTimes(2)
    await read(1)
    expect(load).toHaveBeenCalledTimes(3)
})

it('invalida por gravação HTTP confirmada e troca ativa do COTAHIST, preservando consultas em prévias e erros', async () => {
    const load = vi.fn(async () => 0)
    const read = () => dashboardRead(1, 'month', load)
    await read()
    const ok = { adapter: async (config: import('axios').InternalAxiosRequestConfig) =>
        ({ config, status: 201, statusText: 'ok', headers: {}, data: {} }) }
    await api.post('/api/imports/b3/incomes/preview', {}, ok)
    await api.post('/transactions/redemptions/preview', { portfolioId: 1 }, ok)
    await expect(api.post('/transactions', {}, { adapter: async () => { throw Error('rejeitada') } })).rejects.toThrow()
    await read()
    expect(load).toHaveBeenCalledTimes(1)
    await api.post('/transactions/purchases', { portfolioId: 1 }, ok)
    await read()
    await api.delete('/transactions/4', ok)
    await read()
    await api.post('/api/imports/b3/reversals/1', {}, ok)
    await read()
    notifyArchiveChange()
    await read()
    expect(load).toHaveBeenCalledTimes(5)
    clearDashboardCache()
})
