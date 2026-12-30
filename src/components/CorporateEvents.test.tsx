import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CorporateEvents from './CorporateEvents'
import api from '../services/api'

vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
const portfolio = { id: 2, name: 'Teste', createdAt: '', description: '' }
const review = { kind: 'BONUS', line: 2, date: '2025-03-12', origin: 'ITSA4', quantity: 26, document: '' }
const row = {
    source: { line: 2, product: 'ITSA4', description: 'Bonificação', detected: 'BONUS', quantity: 26 },
    review, status: 'PENDING', reason: 'Confira o custo', before: { quantity: 100, cost: 1000, average: 10 },
}
const ready = { ...row, status: 'READY', token: 'checked', reason: 'Prévia conferida',
    after: { quantity: 126, cost: 1052, average: 8.34920635 } }

beforeEach(() => {
    vi.mocked(api.get).mockResolvedValue({ data: [] })
    vi.mocked(api.post).mockResolvedValue({ data: { rows: [row], ignored: 0 } })
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

async function upload() {
    render(<CorporateEvents portfolios={[portfolio]} />)
    fireEvent.change(screen.getByLabelText(/Planilha/), { target: { files: [new File(['x'], 'mov.xlsx')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    fireEvent.click(await screen.findByText('Revisar'))
}
it('recalcula a linha, invalida a confirmação ao editar e exige aceite explícito', async () => {
    await upload()
    expect(screen.queryByText('Confirmar evento')).toBeNull()
    fireEvent.change(screen.getByLabelText(/Custo total atribuído/), { target: { value: '52,00' } })
    fireEvent.change(screen.getByLabelText('Referência documental'), { target: { value: 'Ata de março' } })
    vi.mocked(api.post).mockResolvedValueOnce({ data: { rows: [ready], ignored: 0 } })
    fireEvent.click(screen.getByText('Recalcular prévia'))
    const button = await screen.findByText('Confirmar evento')
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('126')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(screen.getByLabelText(/Custo total atribuído/), { target: { value: '53' } })
    expect(screen.queryByText('Confirmar evento')).toBeNull()
    expect(api.post).toHaveBeenCalledTimes(2)
    vi.mocked(api.post).mockResolvedValueOnce({ data: { rows: [ready], ignored: 0 } })
    fireEvent.click(screen.getByText('Recalcular prévia'))
    fireEvent.click(await screen.findByRole('checkbox'))
    fireEvent.click(screen.getByText('Confirmar evento'))
    await screen.findByText(/Evento confirmado/)
    const [url, body] = vi.mocked(api.post).mock.calls[3]
    expect(url).toBe('/portfolios/2/corporate-events/confirm')
    expect((body as FormData).get('confirmed')).toBe('true')
    expect((body as FormData).get('token')).toBe('checked')
    expect((body as FormData).get('review')).toContain('"amount":"53"')
})
it('mantém direitos e duplicatas sem ação financeira', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { ignored: 0, rows: [{ ...row, source: { ...row.source, detected: 'RIGHT' },
        reason: 'Direito não comprova exercício' }, { ...row, source: { ...row.source, line: 3 }, status: 'DUPLICATE' }] } })
    render(<CorporateEvents portfolios={[portfolio]} />)
    fireEvent.change(screen.getByLabelText(/Planilha/), { target: { files: [new File(['x'], 'mov.xlsx')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    await screen.findByText('Duplicado')
    for (const button of screen.getAllByText('Revisar')) {
        fireEvent.click(button)
        expect(screen.queryByText('Recalcular prévia')).toBeNull()
        expect(screen.queryByText('Confirmar evento')).toBeNull()
    }
})
it('combina ativo, tipo e situação e mantém ignoradas fora do resumo', async () => {
    const item = (line: number, origin: string, kind: string, status: string) => ({
        ...row, source: { ...row.source, line, product: origin }, review: { ...review, line, origin, kind },
        reason: 'Linha selecionada ' + line, status,
    })
    const rows = [item(2, 'ABCB4', 'UPDATE', 'PENDING'), item(3, 'ALZR11', 'UPDATE', 'PENDING'),
        item(4, 'ABCB4', 'BONUS', 'PENDING'), item(5, 'ABCB4', 'UPDATE', 'DUPLICATE')]
    vi.mocked(api.post).mockResolvedValueOnce({ data: { rows, ignored: 291 } })
    render(<CorporateEvents portfolios={[portfolio]} />)
    fireEvent.change(screen.getByLabelText(/Planilha/), { target: { files: [new File(['x'], 'mov.xlsx')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    await screen.findByText('4 de 4 na conferência')
    expect(screen.getByText(/Movimentações ignoradas/).textContent).toContain('291')
    expect(screen.getByText('Pendentes', { selector: 'dt' }).nextElementSibling?.textContent).toBe('3')
    fireEvent.change(screen.getByLabelText('Ativo'), { target: { value: 'ABCB4' } })
    expect(screen.getByText('3 de 4 na conferência')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Tipo de evento'), { target: { value: 'UPDATE' } })
    expect(screen.getByText('2 de 4 na conferência')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'PENDING' } })
    expect(screen.getByText('1 de 4 na conferência')).toBeTruthy()
    expect(screen.getByText('Linha selecionada 2')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'READY' } })
    expect(screen.getByText('Nenhum evento corresponde aos filtros.')).toBeTruthy()
    expect(api.post).toHaveBeenCalledTimes(1)
})
it('mostra a contagem mesmo se a planilha tiver apenas movimentações ignoradas', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { rows: [], ignored: 295 } })
    render(<CorporateEvents portfolios={[portfolio]} />)
    fireEvent.change(screen.getByLabelText(/Planilha/), { target: { files: [new File(['x'], 'mov.xlsx')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    expect((await screen.findByText(/Movimentações ignoradas/)).textContent).toContain('295')
    expect(screen.getByText('Nenhum evento identificado nesta planilha.')).toBeTruthy()
    expect(screen.queryByText('Revisar')).toBeNull()
})
it('consulta histórico sem arquivo e pede motivo para estornar', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ id: 7, row: ready, fileName: 'mov.xlsx', appliedAt: '2025-03-14T15:00:00Z' }] })
    render(<CorporateEvents portfolios={[portfolio]} />)
    fireEvent.click(await screen.findByText('Estornar'))
    expect(screen.getByText('Confirmar estorno').hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('Motivo do estorno'), { target: { value: 'Ata retificada' } })
    fireEvent.click(screen.getByText('Confirmar estorno'))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/portfolios/2/corporate-events/7/reverse',
        { reason: 'Ata retificada', confirmed: true }))
    await screen.findByText('Estorno registrado.')
})
it('descarta a planilha e a prévia ao trocar a carteira', async () => {
    render(<CorporateEvents portfolios={[portfolio, { ...portfolio, id: 3, name: 'Outra' }]} />)
    fireEvent.change(screen.getByLabelText('Carteira'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText(/Planilha/), { target: { files: [new File(['x'], 'mov.xlsx')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    await screen.findByText('Revisar')
    fireEvent.change(screen.getByLabelText('Carteira'), { target: { value: '3' } })
    expect(screen.queryByText('Revisar')).toBeNull()
    expect(screen.getByText('Gerar prévia').hasAttribute('disabled')).toBe(true)
})
