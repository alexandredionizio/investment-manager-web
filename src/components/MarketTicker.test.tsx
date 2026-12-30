import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarketTicker } from './MarketTicker'
import { getMarketTicker, MARKET_TICKER_REFRESH_MS } from '../services/marketTickerService'

vi.mock('../services/marketTickerService', () => ({ getMarketTicker: vi.fn(), MARKET_TICKER_REFRESH_MS: 300_000 }))
const items = [
    { symbol: 'IBOV', kind: 'INDEX' as const, currency: null, price: 169757.39, changePercent: .27, quotedAt: null, source: 'BRAPI' },
    { symbol: 'PETR4', kind: 'STOCK' as const, currency: 'BRL' as const, price: 44.04, changePercent: -.05, quotedAt: null, source: 'BRAPI' },
    { symbol: 'EUR', kind: 'CURRENCY' as const, currency: 'BRL' as const, price: 6.12, changePercent: 0, quotedAt: null, source: 'BRAPI' },
]
beforeEach(() => {
    vi.mocked(getMarketTicker).mockReset().mockResolvedValue({ items, fetchedAt: '2026-11-17T12:00:00Z' })
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('MarketTicker', () => {
    it('formats BRL, index points and signed daily variations with an accessible single list', async () => {
        render(<MarketTicker />)
        const list = await screen.findByRole('list')
        expect(within(list).getByText('169.757,39')).toBeTruthy()
        expect(within(list).getByText(/44,04/).textContent).toContain('R$')
        expect(within(list).getByText(/\+0,27%/).className).toContain('--positive')
        expect(within(list).getByText(/-0,05%/).className).toContain('--negative')
        expect(within(list).getByText(/0,00%/).className).toContain('--neutral')
        expect(screen.getAllByRole('list')).toHaveLength(1)
        expect(document.querySelectorAll('.market-ticker__group')).toHaveLength(2)
    })
    it('exibe os quatro indicadores HG, coleta em Brasília e preços de câmbio distintos', async () => {
        const fetchedAt = '2026-12-23T13:00:00Z'
        const hg = { source: 'HG Brasil', quotedAt: null, fetchedAt }
        vi.mocked(getMarketTicker).mockResolvedValue({ onDemand: true, fetchedAt, items: [
            { ...hg, kind: 'INDEX', symbol: 'IBOV', currency: null, price: 166987.44, changePercent: .63 },
            { ...hg, kind: 'INDEX', symbol: 'IFIX', currency: null, price: 3626.87, changePercent: 1.85 },
            { ...hg, kind: 'CURRENCY', symbol: 'USD', currency: 'BRL', price: 5.642, sell: 5.6486, changePercent: -.05 },
            { ...hg, kind: 'CURRENCY', symbol: 'EUR', currency: 'BRL', price: 6.0462, sell: 6.0496, changePercent: .34 },
        ] })
        render(<MarketTicker />)
        const rows = within(await screen.findByRole('list')).getAllByRole('listitem')
        expect(rows).toHaveLength(4)
        for (const row of rows) {
            expect(row.textContent).toContain('HG Brasil')
            expect(row.title).toContain('Horário da cotação não informado')
            expect(row.title).toMatch(/Coleta em 23\/12\/2026.*10:00:00 \(Brasília\)/)
        }
        expect(rows[0].textContent).toMatch(/IBOV.*166\.987,44.*\+0,63%/)
        expect(rows[1].textContent).toMatch(/IFIX.*3\.626,87.*\+1,85%/)
        expect(rows[2].textContent).toMatch(/USD.*Compra.*5,642.*Venda.*5,6486.*-0,05%/)
        expect(rows[3].textContent).toMatch(/EUR.*Compra.*6,0462.*Venda.*6,0496.*\+0,34%/)
    })
    it('lets the user pause and resume the continuous strip', async () => {
        render(<MarketTicker />)
        const pause = await screen.findByRole('button', { name: 'Pausar cotações' })
        fireEvent.click(pause)
        expect(screen.getByRole('region').className).toContain('market-ticker--paused')
        fireEvent.click(screen.getByRole('button', { name: 'Retomar cotações' }))
        expect(screen.getByRole('region').className).not.toContain('market-ticker--paused')
    })
    it('keeps available items and handles an empty response discreetly', async () => {
        vi.mocked(getMarketTicker).mockResolvedValue({ items: [items[1]], fetchedAt: '' })
        const view = render(<MarketTicker />)
        expect(within(await screen.findByRole('list')).getAllByRole('listitem')).toHaveLength(1)
        view.unmount()
        vi.mocked(getMarketTicker).mockResolvedValue({ items: [], fetchedAt: '' })
        render(<MarketTicker />)
        expect(await screen.findByText('Cotações temporariamente indisponíveis.')).toBeTruthy()
        expect(screen.queryByRole('button')).toBeNull()
    })
    it('does not expose technical failures', async () => {
        vi.mocked(getMarketTicker).mockRejectedValue(new Error('secret-provider-body'))
        render(<MarketTicker />)
        expect(await screen.findByText('Cotações temporariamente indisponíveis.')).toBeTruthy()
        expect(document.body.textContent).not.toContain('secret')
    })
    it('separa compra e venda sem inventar variação ou consultar por aba', async () => {
        vi.useFakeTimers()
        vi.mocked(getMarketTicker).mockResolvedValue({ onDemand: true, fetchedAt: '', items: [
            { ...items[2], source: 'HG Brasil', sell: 6.25, changePercent: null },
        ] })
        render(<MarketTicker />)
        await act(async () => { await vi.advanceTimersByTimeAsync(1800000) })
        const list = screen.getByRole('list')
        expect(list.textContent).toContain('Compra')
        expect(list.textContent).toMatch(/Venda.*6,25/)
        expect(list.textContent).toContain('HG Brasil')
        expect(list.textContent).not.toContain('%')
        expect(getMarketTicker).toHaveBeenCalledTimes(1)
    })

    it('refreshes periodically, skips hidden tabs and stops on unmount', async () => {
        vi.useFakeTimers()
        const view = render(<MarketTicker />)
        await act(async () => {})
        expect(getMarketTicker).toHaveBeenCalledTimes(1)
        await act(async () => { await vi.advanceTimersByTimeAsync(MARKET_TICKER_REFRESH_MS) })
        expect(getMarketTicker).toHaveBeenCalledTimes(2)
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        fireEvent(document, new Event('visibilitychange'))
        await act(async () => { await vi.advanceTimersByTimeAsync(MARKET_TICKER_REFRESH_MS * 2) })
        expect(getMarketTicker).toHaveBeenCalledTimes(2)
        Object.defineProperty(document, 'hidden', { configurable: true, value: false })
        await act(async () => { fireEvent(document, new Event('visibilitychange')) })
        expect(getMarketTicker).toHaveBeenCalledTimes(3)
        view.unmount()
        await vi.advanceTimersByTimeAsync(MARKET_TICKER_REFRESH_MS)
        expect(getMarketTicker).toHaveBeenCalledTimes(3)
    })
})
