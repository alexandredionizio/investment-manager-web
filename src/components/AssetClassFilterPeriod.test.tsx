import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AssetClassFilter } from './AssetClassFilter'
import api from '../services/api'
import type { PositionMarketResponse } from '../types/position'

vi.mock('../services/api', () => ({ default: { get: vi.fn() } }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const positions: PositionMarketResponse[] = [{
  assetId: 1, assetTicker: 'PETR4', assetType: 'STOCK', quantity: 10,
  averagePrice: 10, totalCost: 100, currentPrice: 12, currentValue: 120,
  profitLoss: 20, profitabilityPercent: 20, valuationStatus: 'AVAILABLE',
}]


function response(value: number | null) {
  const item = { status: value === null ? 'UNAVAILABLE' : 'AVAILABLE', totalReturn: value,
    startDate: '2026-01-01', endDate: '2026-12-29', reason: value === null ? 'Pregão sem cobertura em 2026-12-10' : null }
  return { data: [{ assetClass: 'STOCK', ...item, assets: [{ assetId: 1, ...item }] }] }
}

describe('IM-065: consulta por carteira e período', () => {
  it('inicia em Total e expande sem outra consulta, mesmo em StrictMode', async () => {
    vi.mocked(api.get).mockResolvedValue(response(0))
    render(<StrictMode><AssetClassFilter positions={positions} portfolioId={7} /></StrictMode>)
    const selector = screen.getByRole('combobox', { name: 'Rentabilidade' }) as HTMLSelectElement
    expect(selector.value).toBe('ALL')
    expect(screen.getByRole('columnheader', { name: 'Rentabilidade (Total)' })).toBeTruthy()
    await screen.findByText('0,00%')
    fireEvent.click(screen.getByRole('button', { name: /Ações/ }))
    expect(screen.getAllByText('0,00%')).toHaveLength(2)
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/portfolios/7/returns/by-class', { params: { period: 'ALL' } })
  })

  it('troca para 12M e 1M na classe e no ativo, preservando variação', async () => {
    vi.mocked(api.get).mockResolvedValueOnce(response(.4641)).mockResolvedValueOnce(response(.331)).mockResolvedValueOnce(response(.21))
    render(<AssetClassFilter positions={positions} portfolioId={7} />)
    fireEvent.click(screen.getByRole('button', { name: /Ações/ }))
    const selector = screen.getByRole('combobox', { name: 'Rentabilidade' })
    const tickerRow = screen.getByText('PETR4').closest('tr')!
    await screen.findAllByText('+46,41%')
    for (const [period, label, rate] of [['ONE_YEAR', '12M', '+33,10%'], ['ONE_MONTH', '1M', '+21,00%']]) {
      fireEvent.change(selector, { target: { value: period } })
      expect(await screen.findAllByText(rate)).toHaveLength(2)
      expect(api.get).toHaveBeenLastCalledWith('/portfolios/7/returns/by-class', { params: { period } })
      expect(screen.getByRole('columnheader', { name: `Rentabilidade (${label})` })).toBeTruthy()
      expect(tickerRow.textContent).toContain('+20,00%')
    }
    expect(api.get).toHaveBeenCalledTimes(3)
  })

  it('distingue zero parcial e ativo completo e remove o aviso após atualização', async () => {
    const item = response(0).data[0]
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ ...item, status: 'PARTIAL', endDate: '2026-12-23',
      requested: { startDate: item.startDate, endDate: item.endDate },
      interruption: { date: '2026-12-28', reason: 'SESSION_MISSING', ticker: 'ALFA3' } }] })
      .mockResolvedValueOnce(response(.11))
    render(<AssetClassFilter positions={positions} portfolioId={7} />)
    fireEvent.click(screen.getByRole('button', { name: /Ações/ }))
    fireEvent.click(await screen.findByText('Parcial até 23/12/2026'))
    expect(screen.getAllByText('0,00%')).toHaveLength(2)
    expect(screen.getByText(/ALFA3 · Pregão sem cobertura em 28\/12\/2026/)).toBeTruthy()
    fireEvent.focus(window)
    expect(await screen.findAllByText('+11,00%')).toHaveLength(2)
    expect(screen.queryByText(/Parcial até/)).toBeNull()
  })

  it('descarta respostas atrasadas, informa a primeira lacuna e consulta novamente ao recuperar foco', async () => {
    let finish!: (value: ReturnType<typeof response>) => void
    vi.mocked(api.get).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response(.15))
    const view = render(<AssetClassFilter positions={positions} portfolioId={7} />)
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ONE_MONTH' } })
    view.rerender(<AssetClassFilter positions={positions} portfolioId={8} />)
    fireEvent.click(await screen.findByText('Indisponível'))
    expect(screen.getByText(/10\/12\/2026/)).toBeTruthy()
    await act(async () => finish(response(.99)))
    expect(screen.queryByText('+99,00%')).toBeNull()
    expect(screen.queryByText('0,00%')).toBeNull()
    fireEvent.focus(window)
    await screen.findByText('+15,00%')
    expect(api.get).toHaveBeenLastCalledWith('/portfolios/8/returns/by-class', { params: { period: 'ONE_MONTH' } })
  })
})
