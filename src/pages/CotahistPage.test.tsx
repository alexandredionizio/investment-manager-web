import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import api from '../services/api'
import CotahistPage from './CotahistPage'

vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../components/Header', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('oculta os controles quando a permissão é negada', async () => {
    vi.mocked(api.get).mockRejectedValue({ isAxiosError: true, response: { status: 403 } })
    render(<CotahistPage />)
    expect((await screen.findByRole('alert')).textContent).toContain('Acesso restrito')
    expect(screen.queryByText('Gerar prévia')).toBeNull()
})

it('vincula a confirmação ao trabalho e exige aceite das diferenças', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { versions: [], history: [], limit: 268435456 } })
    const coverage = { first: '2025-01-02', last: '2025-01-02', sessions: 1, gaps: [], status: 'Histórico incompleto' }
    vi.mocked(api.post).mockResolvedValueOnce({ data: { id: 'job', phase: 'Prévia disponível', year: 2025,
        name: 'anual.zip', preview: { proposed: coverage, previous: coverage, verdict: 'Apto com ressalvas',
            preserved: 2, missing: 0, corrected: 1, conflicts: 0, added: 0, lostDays: [], addedDays: 0,
            identified: ['TEST3'], absent: [], changes: [] } } })
        .mockResolvedValueOnce({ data: { phase: 'Concluído', name: 'anual.zip' } })
    render(<CotahistPage />)
    fireEvent.change(await screen.findByLabelText(/Arquivo ZIP/), { target: { files: [new File(['abc'], 'anual.zip')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    const submit = await screen.findByText('Confirmar importação')
    expect(submit.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(submit)
    expect(await screen.findByText(/Concluído/)).toBeTruthy()
    expect(api.post).toHaveBeenLastCalledWith('/admin/cotahist/jobs/job/confirm', { confirmed: true })
})

it('conta apenas versões ativas e descarta o arquivo ao consultar outro ano', async () => {
    const coverage = { first: '2025-01-02', last: '2025-01-02', sessions: 1, gaps: [], status: 'Atualizado' }
    const v = { year: 2025, name: 'arquivo.zip', active: true, key: 'a', importDate: '', assets: 1,
        size: 100, quotes: 10, coverage, fileAvailable: true, importedAt: '2025-01-03T10:00:00Z' }
    vi.mocked(api.get).mockResolvedValue({ data: { versions: [v, { ...v, key: 'b', active: false }],
        history: [], currentYear: 2026, limit: 268435456 } })
    render(<CotahistPage />)
    const input = await screen.findByLabelText(/Arquivo ZIP/)
    fireEvent.change(input, { target: { files: [new File(['ok'], 'ano.zip')] } })
    expect(screen.getByText('Gerar prévia').hasAttribute('disabled')).toBe(false)
    expect(screen.getByText(/Versões ativas/).textContent).toContain('10 cotações')
    fireEvent.click(screen.getByRole('button', { name: 'Consultar 2025' }))
    expect(screen.getByText('Gerar prévia').hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Nenhuma atividade administrativa/)).toBeTruthy()
})

it('mostra arquivo idêntico sem alerta de falha', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { versions: [], history: [], limit: 268435456 } })
    vi.mocked(api.post).mockResolvedValue({ data: { phase: 'Informação', code: 'IDENTICAL' } })
    render(<CotahistPage />)
    fireEvent.change(await screen.findByLabelText(/Arquivo ZIP/), { target: { files: [new File(['ok'], 'ano.zip')] } })
    fireEvent.click(screen.getByText('Gerar prévia'))
    expect(await screen.findByText('Histórico já atualizado')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
})

function renderLegacyVersions() {
    const coverage = { first: '2026-01-02', last: '2026-12-23', sessions: 244, gaps: [], status: 'Atualizado' }
    const current = { year: 2026, name: 'COTAHIST_A2026.ZIP', active: true, key: '2_105151274', legacy: true,
        size: 105151274, assets: 41, quotes: 9938, coverage, fileAvailable: true, importedAt: '2026-12-26T10:00:00Z',
        integrity: 'Integridade confirmada' }
    const prior = { ...current, active: false, size: 92077129, key: '1_92077129', quotes: 8885, fileAvailable: false,
        integrity: 'Arquivo indisponível', coverage: { ...coverage, last: '2026-11-13', sessions: 217 } }
    vi.mocked(api.get).mockResolvedValue({ data: { versions: [current, prior], currentYear: 2026, history: [], limit: 268435456 } })
    render(<CotahistPage />)
}

it('envia o backup renomeado apenas para a versão escolhida e ignora o ZIP de atualização na conferência local', async () => {
    renderLegacyVersions()
    const [active, prior] = (await screen.findAllByRole('article')).map(el => within(el))
    const backup = new File(['abc'], 'COTAHIST_A2026_2026-11-13.ZIP')
    vi.mocked(api.post).mockResolvedValue({ data: { code: 'VERIFIED', phase: 'Concluído' } })
    fireEvent.change(screen.getByLabelText(/Arquivo ZIP/), { target: { files: [backup] } })
    expect(prior.getByText('Verificar cópia').hasAttribute('disabled')).toBe(true)
    fireEvent.click(active.getByText('Verificar arquivo armazenado'))
    expect(await active.findByText(/Verificação concluída/)).toBeTruthy()
    expect(api.post).toHaveBeenLastCalledWith('/admin/cotahist/2026/verify/2_105151274', undefined, undefined)
    fireEvent.change(prior.getByLabelText(/13\/11\/2026 · 92\.077\.129 bytes · 8\.885 cotações/), { target: { files: [backup] } })
    expect(active.getByText('Verificar cópia').hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Gerar prévia').hasAttribute('disabled')).toBe(true)
    fireEvent.click(prior.getByText('Verificar cópia'))
    expect(await prior.findByText(/Verificação concluída/)).toBeTruthy()
    expect(api.post).toHaveBeenLastCalledWith('/admin/cotahist/2026/verify/1_92077129', backup,
        expect.objectContaining({ params: { name: backup.name } }))
    expect(prior.getByText('Verificar cópia').hasAttribute('disabled')).toBe(true)
})

it('isola o alerta de cópia incompatível e limpa a seleção na troca de versão ou ano', async () => {
    renderLegacyVersions()
    const [active, prior] = (await screen.findAllByRole('article')).map(el => within(el))
    const backup = new File(['abc'], 'novembro.zip')
    const select = (card: typeof prior) => fireEvent.change(card.getByLabelText(/Selecionar cópia/), { target: { files: [backup] } })
    select(prior)
    select(active)
    expect(prior.getByText('Verificar cópia').hasAttribute('disabled')).toBe(true)
    vi.mocked(api.post).mockResolvedValue({ data: { phase: 'Divergência', code: 'COPY_MISMATCH', error: 'Cópia incompatível.' } })
    fireEvent.click(active.getByText('Verificar cópia'))
    expect((await active.findByRole('alert')).textContent).toContain('Cópia incompatível')
    expect(active.getByText('Integridade confirmada')).toBeTruthy()
    expect(prior.queryByRole('alert')).toBeNull()
    select(prior)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2025' } })
    fireEvent.click(screen.getByText('2026', { selector: 'button' }))
    expect(screen.getAllByText('Verificar cópia').every(button => button.hasAttribute('disabled'))).toBe(true)
})
