import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import B3RejectedAttemptHistory from './B3RejectedAttemptHistory'
import { listB3RejectedAttempts, resolveB3RejectedRow } from '../services/b3ImportService'

const actions = vi.hoisted(() => ({ preview: vi.fn(), commit: vi.fn(), restore: vi.fn(), register: vi.fn() }))
const trade = { excelRow: 10, tradeDate: '2026-10-09', institution: 'Exemplo', ticker: 'BARI11', quantity: 2,
  movementType: 'Compra', market: 'Vista', expiry: '-', unitPrice: 15, totalValue: 30, errors: [], warnings: [] }
vi.mock('../services/b3ImportService', () => ({ b3Pending: () => actions, listB3RejectedAttempts: vi.fn(), resolveB3RejectedAttempt: vi.fn(), resolveB3RejectedRow: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('B3RejectedAttemptHistory', () => {
  it('consulta somente após ação do usuário e apresenta linhas sem IDs internos', async () => {
    vi.mocked(listB3RejectedAttempts).mockResolvedValue([{ id: 81, fileName: 'negociacao.xlsx',
      rejectedAt: '2026-11-12T15:00:00-03:00', reason: 'Conciliação alterada',
      rows: [{ excelRow: 4, reason: 'Quantidade inválida' }] }])
    render(<B3RejectedAttemptHistory portfolioId={6} />)
    expect(listB3RejectedAttempts).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Consultar rejeições' }))
    await waitFor(() => expect(listB3RejectedAttempts).toHaveBeenCalledTimes(1))
    expect(listB3RejectedAttempts).toHaveBeenCalledWith(expect.anything(), 6)
    await waitFor(() => expect(screen.getByText(/negociacao.xlsx/)).toBeTruthy())
    fireEvent.click(screen.getByText(/negociacao.xlsx/))
    expect(screen.getByRole('region', { name: 'Histórico de importações rejeitadas' }).textContent)
      .toMatch(/Linha\s*4.*Quantidade inválida/)
    expect(screen.getByText('Dados antigos incompletos')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ver prévia' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Histórico de importações rejeitadas' }).textContent)
      .not.toMatch(/Lote #81|Carteira #6|ID 81/)
  })
  it('permite arquivar pendência com justificativa sem apagar seu histórico', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(listB3RejectedAttempts)
      .mockResolvedValueOnce([{ id: 91, fileName: 'b3.xlsx', rejectedAt: '2026-11-15T19:00:00-03:00',
        reason: 'Importação parcial', resolutionStatus: 'OPEN', rows: [{ trade, excelRow: 10, ticker: 'BARI11', reason: 'Sem cadastro', resolutionStatus: 'OPEN' }] }])
      .mockResolvedValueOnce([{ id: 91, fileName: 'b3.xlsx', rejectedAt: '2026-11-15T19:00:00-03:00',
        reason: 'Importação parcial', resolutionStatus: 'OPEN', rows: [{ excelRow: 10, ticker: 'BARI11', reason: 'Sem cadastro', resolutionStatus: 'RESOLVED' }] }])
    render(<B3RejectedAttemptHistory portfolioId={6} />)
    fireEvent.click(screen.getByRole('button', { name: 'Consultar rejeições' }))
    await waitFor(() => expect(screen.getByText(/b3.xlsx/)).toBeTruthy())
    fireEvent.click(screen.getByText(/b3.xlsx/))
    fireEvent.click(screen.getByLabelText('Selecionar linha 10'))
    fireEvent.click(screen.getByText('Conferir correção já importada'))
    fireEvent.change(screen.getByLabelText(/Motivo da resolução/),
      { target: { value: 'Ativo corrigido e importado em novo arquivo B3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar linha 10 após conferência' }))
    await waitFor(() => expect(resolveB3RejectedRow).toHaveBeenCalledWith(
      expect.anything(), 6, 91, 10, 'Ativo corrigido e importado em novo arquivo B3'))
    await waitFor(() => expect(screen.getByText(/Arquivada/)).toBeTruthy())
    expect(screen.getByText('Linha 10')).toBeTruthy()
    expect(screen.getByText('BARI11')).toBeTruthy()
    vi.restoreAllMocks()
  })

  it('falha de consulta não é apresentada como histórico vazio', async () => {
    vi.mocked(listB3RejectedAttempts).mockRejectedValue(new Error('indisponível'))
    render(<B3RejectedAttemptHistory portfolioId={6} />)
    fireEvent.click(screen.getByRole('button', { name: 'Consultar rejeições' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Não foi possível consultar/))
    expect(screen.queryByText(/Nenhuma tentativa rejeitada/)).toBeNull()
  })

  it('filtra e confirma somente as linhas aptas, invalidando prévias após troca do filtro', async () => {
    const rows = [
      { trade, ticker: trade.ticker, excelRow: 10, reason: 'Pendente' },
      { trade: { ...trade, ticker: 'VALE3', excelRow: 12 }, ticker: 'VALE3', excelRow: 12, reason: 'Sem ativo' },
    ]
    vi.mocked(listB3RejectedAttempts).mockResolvedValueOnce([{ id: 4, fileName: 'sintetico.xlsx',
      rejectedAt: '2026-11-12T15:00:00-03:00', reason: 'Parcial', rows }]).mockResolvedValueOnce([])
    const review = { fingerprint: 'preview', eligible: [trade], blocked: [{ excelRow: 12, reason: 'Ambígua' }] }
    actions.preview.mockResolvedValue(review)
    actions.commit.mockResolvedValue({ importedRows: 1 })
    render(<B3RejectedAttemptHistory portfolioId={6} portfolioName="Carteira de teste" />)
    fireEvent.click(screen.getByText('Consultar rejeições'))
    await screen.findByText('sintetico.xlsx')
    fireEvent.change(screen.getByLabelText('Ativo'), { target: { value: 'vale' } })
    expect(screen.queryByText('BARI11')).toBeNull()
    fireEvent.click(screen.getByLabelText('Selecionar linha 12'))
    fireEvent.change(screen.getByLabelText('Ativo'), { target: { value: '' } })
    expect((screen.getByText('Ver prévia') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/Selecionar todas/))
    fireEvent.click(screen.getByText('Ver prévia'))
    await screen.findByText('Ambígua')
    expect(actions.preview).toHaveBeenCalledWith(4, [10,12])
    expect((screen.getByText('Confirmar reprocessamento') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'RESOLVED' } })
    expect(screen.queryByText('Confirmar reprocessamento')).toBeNull()
    expect(actions.commit).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'OPEN' } })
    fireEvent.click(screen.getByLabelText(/Selecionar todas/))
    fireEvent.click(screen.getByText('Ver prévia'))
    fireEvent.click(await screen.findByLabelText(/Conferi a prévia/))
    fireEvent.click(screen.getByText('Confirmar reprocessamento'))
    await screen.findByText(/Histórico atualizado/)
    expect(actions.commit).toHaveBeenCalledWith(4, review)
  })
})
