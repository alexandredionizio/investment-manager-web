import B3ExpectedIncomePreview from './B3ExpectedIncomePreview'
import { previewB3ExpectedIncomes, reconcileB3ExpectedIncomes, commitB3ExpectedIncomes } from '../services/b3ExpectedIncomeService'
import { findAllPortfolios } from '../services/portfolioService'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../services/b3ExpectedIncomeService', () => ({ previewB3ExpectedIncomes: vi.fn(), reconcileB3ExpectedIncomes: vi.fn(), commitB3ExpectedIncomes: vi.fn() }))
vi.mock('../services/portfolioService', () => ({ findAllPortfolios: vi.fn() }))
const report = { fileName: 'eventos.xlsx', totalRows: 1, recognizedRows: 1, skippedRows: 0,
  rows: [{ excelRow: 2, product: 'PETR4', eventType: 'Dividendo', type: 'DIVIDEND' as const, expectedPaymentDate: '2026-12-01',
    institution: 'CORRETORA', account: '1', quantity: 100, unitPrice: 0.5, expectedNetAmount: 40, errors: [], warnings: [] }] }
const file = new File(['teste'], 'eventos.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
afterEach(() => {
  cleanup()
})
describe('Proventos previstos B3', () => {
  beforeEach(() => { vi.resetAllMocks(); vi.mocked(previewB3ExpectedIncomes).mockResolvedValue(report); vi.mocked(findAllPortfolios).mockResolvedValue([{id: 1, name: 'Teste'}] as Awaited<ReturnType<typeof findAllPortfolios>>) })
  it('apenas pré-visualiza, sem registrar crédito automaticamente', async () => {
    render(<B3ExpectedIncomePreview />)
    expect(screen.getByRole('list', { name: 'Etapas da importação de proventos previstos' }).querySelectorAll('li')).toHaveLength(3)
    expect(screen.getByText('Excel (.xlsx), até 10 MB.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Planilha de Eventos (.xlsx)'), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Pré-visualizar proventos previstos' }))
    expect(await screen.findByText('PETR4')).toBeTruthy()
    expect(screen.getByText(/R\$\s*40,00/)).toBeTruthy()
    expect(commitB3ExpectedIncomes).not.toHaveBeenCalled()
  })
  it('exige carteira, conciliação, seleção e confirmação antes de registrar previsão', async () => {
    vi.mocked(reconcileB3ExpectedIncomes).mockResolvedValue({ portfolioId: 1, total: 1, ready: 1, blocked: 0,
      rows: [{ excelRow: 2, ticker: 'PETR4', assetId: 10, status: 'READY', messages: [] }] })
    vi.mocked(commitB3ExpectedIncomes).mockResolvedValue({ imported: 1, totalExpectedNet: 40 })
    render(<B3ExpectedIncomePreview />)
    fireEvent.change(screen.getByLabelText('Planilha de Eventos (.xlsx)'), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Pré-visualizar proventos previstos' }))
    await screen.findByText('PETR4')
    await waitFor(() => expect(findAllPortfolios).toHaveBeenCalledOnce())
    fireEvent.change(screen.getByLabelText('Carteira de destino'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Conferir ativos e duplicidades' }))
    await screen.findByText('Pronto para importar')
    expect(commitB3ExpectedIncomes).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Importar previsão linha 2'))
    fireEvent.click(screen.getByLabelText(/Confirmo a importação dos eventos selecionados/))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar importação de 1 previsão' }))
    await waitFor(() => expect(commitB3ExpectedIncomes).toHaveBeenCalledOnce())
    expect(await screen.findByText(/Previsão registrada · 1 evento/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver proventos da carteira' }).getAttribute('href')).toBe('/incomes')
    expect(screen.getByRole('link', { name: 'Ver indicadores atualizados' }).getAttribute('href')).toBe('/dashboard')
  })
  it('mostra apenas o total líquido elegível e invalida o aceite ao limpar ou mudar a carteira', async () => {
    vi.mocked(findAllPortfolios).mockResolvedValue([{id:1,name:'Teste'}, {id:2,name:'Controle'}] as Awaited<ReturnType<typeof findAllPortfolios>>)
    vi.mocked(previewB3ExpectedIncomes).mockResolvedValue({ ...report, totalRows: 3, recognizedRows: 3,
      rows: [2,3,4].map(excelRow => ({ ...report.rows[0], excelRow })) })
    vi.mocked(reconcileB3ExpectedIncomes).mockResolvedValue({ portfolioId: 1, total: 3, ready: 1, blocked: 2,
      rows: [2,3,4].map(excelRow => ({ excelRow, ticker: 'PETR4', assetId: 10,
        status: excelRow === 2 ? 'READY' : 'BLOCKED', messages: [], duplicate: excelRow === 4 })) })
    render(<B3ExpectedIncomePreview />)
    const upload = screen.getByLabelText('Planilha de Eventos (.xlsx)')
    fireEvent.change(upload, { target: { files: [file] } })
    fireEvent.click(screen.getByText('Pré-visualizar proventos previstos'))
    await screen.findByRole('option', { name: 'Controle' })
    const portfolio = screen.getByLabelText('Carteira de destino')
    fireEvent.change(portfolio, { target: { value: '1' } })
    fireEvent.click(screen.getByText('Conferir ativos e duplicidades'))
    const summary = await screen.findByRole('region', { name: 'Resumo da conferência' })
    const values = () => Array.from(summary.querySelectorAll('strong'), node => node.textContent?.replace(/\s/g, ' '))
    expect(values()).toEqual(['R$ 40,00','R$ 0,00'])
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(screen.getByText(/Detalhamento original/).closest('details')?.open).toBe(false)
    fireEvent.click(screen.getByText('Selecionar proventos prontos'))
    expect(values()).toEqual(['R$ 40,00','R$ 40,00'])
    const auth = screen.getByLabelText(/Confirmo a importação dos eventos/) as HTMLInputElement
    fireEvent.click(auth)
    expect(screen.getByText('Confirmar importação de 1 previsão').hasAttribute('disabled')).toBe(false)
    fireEvent.click(screen.getByText('Limpar seleção'))
    expect(auth.checked).toBe(false)
    expect(values()).toEqual(['R$ 40,00','R$ 0,00'])
    fireEvent.change(portfolio, { target: { value: '2' } })
    expect(screen.queryByRole('region', { name: 'Resumo da conferência' })).toBeNull()
    fireEvent.change(upload, { target: { files: [new File(['novo'], 'novo.xlsx')] } })
    expect(screen.queryByLabelText('Carteira de destino')).toBeNull()
    expect(commitB3ExpectedIncomes).not.toHaveBeenCalled()
  })
})
