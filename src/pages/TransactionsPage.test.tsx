import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import TransactionsPage from './TransactionsPage'
import AssetsPage from './AssetsPage'
import { downloadCsv } from '../utils/csvExport'
import { findAllPortfolios } from '../services/portfolioService'
import { findAllBrokers } from '../services/brokerService'
import { findAllAssets, findAssetIdentifiers } from '../services/assetService'
import { createTransaction, deleteManualTransaction, findTransactionHistory, exportTransactionHistory, findB3Reversals, reverseB3Transaction } from '../services/transactionService'
import { createPurchase, searchInstruments, findSaleOptions } from '../services/instrumentService'
import { confirmRedemption, previewRedemption } from '../services/redemptionService'
vi.mock('../services/redemptionService', () => ({ confirmRedemption: vi.fn(), previewRedemption: vi.fn() }))
vi.mock('../utils/csvExport', async (importOriginal) => ({
    ...await importOriginal<typeof import('../utils/csvExport')>(),
    downloadCsv: vi.fn(),
}))
vi.mock('../services/portfolioService', () => ({ findAllPortfolios: vi.fn() }))
vi.mock('../services/brokerService', () => ({ findAllBrokers: vi.fn() }))
vi.mock('../services/assetService', () => ({ findAllAssets: vi.fn(), findAssetIdentifiers: vi.fn() }))
vi.mock('../services/transactionService', () => ({ createTransaction: vi.fn(), deleteManualTransaction: vi.fn(), findTransactionHistory: vi.fn(), exportTransactionHistory: vi.fn(), findB3Reversals: vi.fn(), reverseB3Transaction: vi.fn() }))
vi.mock('../services/instrumentService', () => ({ createPurchase: vi.fn(), searchInstruments: vi.fn(), findSaleOptions: vi.fn() }))
const trade = {
    id: 99, assetTicker: 'PETR4', assetName: 'Petrobras', brokerName: 'Corretora teste', type: 'BUY' as const,
    quantity: '10.00000000', unitPrice: '25.00000000', total: '250.0000000000000000',
    transactionDate: '2026-09-01', imported: false,
}
function history(id?: number, imported = false) {
    return { items: id ? [{ ...trade, id, imported }] : [], total: id ? 1 : 0, page: 1, size: 20 }
}
afterEach(cleanup)
beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAllPortfolios).mockResolvedValue([{ id: 1, name: 'Principal', description: '', createdAt: '2026-09-01T00:00:00' }, { id: 2, name: 'Outra', description: '', createdAt: '2026-09-01T00:00:00' }])
    vi.mocked(findAllBrokers).mockResolvedValue([{ id: 1, name: 'Corretora teste' }])
    vi.mocked(findTransactionHistory).mockResolvedValue(history())
    vi.mocked(exportTransactionHistory).mockResolvedValue([trade])
    vi.mocked(findB3Reversals).mockResolvedValue([])
    vi.mocked(searchInstruments).mockResolvedValue({ items: [{ ticker: 'PETR4', name: 'Petrobras', type: 'STOCK', exchange: 'B3', assetId: null, requiresReview: false }], page: 1, hasNextPage: false })
    vi.mocked(findSaleOptions).mockResolvedValue([{ assetId: 8, ticker: 'OLDT3', name: 'Histórico', type: 'STOCK', quantityAtDate: 10, chronologicalLimit: 10 }])
})
async function setup() {
    render(<MemoryRouter><TransactionsPage /></MemoryRouter>)
    await waitFor(() => expect(screen.getByText('Principal')).toBeTruthy())
    fireEvent.change(screen.getByLabelText('Selecione a carteira'), { target: { value: '1' } })
    await screen.findByText(/de [01] registros/)
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-09-01' } })
    fireEvent.change(screen.getByLabelText('Corretora'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Preço unitário'), { target: { value: '25' } })
}

it('IM-048: ordena tipo e data antes do ativo/preço e inicia com a data local editável', async () => {
    const { container } = render(<MemoryRouter><TransactionsPage /></MemoryRouter>)
    await screen.findByText('Principal')
    const localNow = new Date()
    const expectedDate = [localNow.getFullYear(), String(localNow.getMonth() + 1).padStart(2, '0'), String(localNow.getDate()).padStart(2, '0')].join('-')
    const data = screen.getByLabelText('Data') as HTMLInputElement
    expect(data.value).toBe(expectedDate)
    const form = container.querySelector('form')
    expect(form).not.toBeNull()
    const position = (id: string) => Array.from(form!.querySelectorAll('input, select')).findIndex(node => node.id === id)
    expect(position('transactionType')).toBeLessThan(position('transactionDate'))
    expect(position('transactionDate')).toBeLessThan(position('instrument-market'))
    expect(position('instrument-query')).toBeLessThan(position('broker'))
    expect(position('broker')).toBeLessThan(position('quantity'))
    expect(position('quantity')).toBeLessThan(position('unitPrice'))
    fireEvent.change(data, { target: { value: '2026-09-01' } })
    expect(data.value).toBe('2026-09-01')
})

it('confirms a catalog purchase without an asset ID and clears the selected instrument after success', async () => {
    await setup()
    fireEvent.change(screen.getByLabelText('Buscar ativo por ticker ou nome'), { target: { value: 'PETR' } })
    await waitFor(() => expect(searchInstruments).toHaveBeenCalled(), { timeout: 10000 })
    fireEvent.click(await screen.findByRole('button', { name: /PETR4 — Petrobras/ }, { timeout: 10000 }))
    fireEvent.click(screen.getByText('Registrar transação'))
    await waitFor(() => expect(createPurchase).toHaveBeenCalledWith({ portfolioId: 1, ticker: 'PETR4', assetType: 'STOCK', brokerId: 1, quantity: 10, unitPrice: 25, transactionDate: '2026-09-01' }))
    expect(createTransaction).not.toHaveBeenCalled(); expect(findAllAssets).not.toHaveBeenCalled()
    await screen.findByText('Transação registrada com sucesso.')
    expect((screen.getByText('Registrar transação') as HTMLButtonElement).disabled).toBe(true)
}, 15000)
it.each(['Data', 'Selecione a carteira', 'Tipo'])('clears the sale selection immediately when %s changes', async label => {
    await setup(); fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'SELL' } })
    await screen.findByText(/OLDT3 — Histórico/)
    fireEvent.change(screen.getByLabelText('Posição para venda'), { target: { value: '8' } })
    expect((screen.getByText('Registrar transação') as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(screen.getByLabelText(label), { target: { value: label === 'Data' ? '2026-09-02' : label === 'Tipo' ? 'BUY' : '2' } })
    expect((screen.getByText('Registrar transação') as HTMLButtonElement).disabled).toBe(true)
    expect(createTransaction).not.toHaveBeenCalled()
    if (label !== 'Tipo') await waitFor(() => expect(findSaleOptions).toHaveBeenLastCalledWith(label === 'Selecione a carteira' ? 2 : 1, label === 'Data' ? '2026-09-02' : '2026-09-01', expect.any(AbortSignal)))
})
it('submits a sale with its internal position ID and refreshes available options', async () => {
    await setup(); fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'SELL' } })
    await screen.findByText(/OLDT3 — Histórico/); fireEvent.change(screen.getByLabelText('Posição para venda'), { target: { value: '8' } })
    fireEvent.click(screen.getByText('Registrar transação'))
    await waitFor(() => expect(createTransaction).toHaveBeenCalledWith({ portfolioId: 1, assetId: 8, brokerId: 1, type: 'SELL', quantity: 10, unitPrice: 25, transactionDate: '2026-09-01' }))
    await waitFor(() => expect(findSaleOptions).toHaveBeenCalledTimes(2)); expect(createPurchase).not.toHaveBeenCalled()
})
it('keeps Assets exclusively as consultation', async () => {
    vi.mocked(findAllAssets).mockResolvedValue([{ id: 1, ticker: 'OLDT3', name: 'Histórico', type: 'STOCK', sector: '', exchange: 'B3' }])
    const { container } = render(<MemoryRouter><AssetsPage /></MemoryRouter>)
    await screen.findByText('OLDT3'); expect(container.querySelector('form')).toBeNull()
    expect(screen.getByText(/A presença nesta lista não garante/)).toBeTruthy()
})

it('IM-050: consulta aliases e ISIN confirmados sem permitir editar ativos históricos', async () => {
    vi.mocked(findAllAssets).mockResolvedValue([{ id: 1, ticker: 'BHIA3', name: 'Casas Bahia', type: 'STOCK', sector: '', exchange: 'B3' }])
    vi.mocked(findAssetIdentifiers).mockResolvedValue([
        { kind: 'TICKER', value: 'VIIA3', exchange: 'B3', source: 'BRAPI', observedName: 'Casas Bahia', effectiveDate: '2023-10-01' },
        { kind: 'ISIN', value: 'BRBHIAACNOR8', exchange: 'B3', source: 'BRAPI', observedName: 'Casas Bahia', effectiveDate: null },
    ])
    const { container } = render(<MemoryRouter><AssetsPage /></MemoryRouter>)
    await screen.findByText('BHIA3')
    expect(findAssetIdentifiers).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Ver histórico' }))
    await screen.findByText(/Ticker: VIIA3/)
    expect(screen.getByText(/ISIN: BRBHIAACNOR8/)).toBeTruthy()
    expect(findAssetIdentifiers).toHaveBeenCalledWith(1)
    expect(container.querySelector('form')).toBeNull()
})

it('removes a manual transaction after confirmation and refreshes the list', async () => {
    const oldConfirm = window.confirm
    window.confirm = vi.fn(() => true)
    try {
        vi.mocked(findTransactionHistory).mockResolvedValueOnce(history(91)).mockResolvedValue(history())
        vi.mocked(deleteManualTransaction).mockResolvedValue(undefined)
        await setup()
        fireEvent.click(await screen.findByRole('button', { name: 'Excluir compra de 10 PETR4 de 01/09/2026' }))
        await waitFor(() => expect(deleteManualTransaction).toHaveBeenCalledWith(91))
        await screen.findByText('Transação excluída com sucesso.')
        await screen.findByText('Nenhuma transação encontrada.')
    } finally {
        window.confirm = oldConfirm
    }
})

it('estorna B3 com motivo e mantém auditoria na tela após confirmação reforçada', async () => {
    const oldConfirm = window.confirm
    const oldPrompt = window.prompt
    window.confirm = vi.fn(() => true)
    window.prompt = vi.fn(() => 'Negociação lançada incorretamente na carteira')
    try {
        vi.mocked(findTransactionHistory).mockResolvedValueOnce(history(101, true)).mockResolvedValue(history())

        vi.mocked(findB3Reversals).mockResolvedValueOnce([]).mockResolvedValue([{
            transactionId: 101, batchId: 2, excelRow: 3, reason: 'Negociação lançada incorretamente na carteira',
            reversedAt: '2026-11-10T12:00:00Z',
        }])
        vi.mocked(reverseB3Transaction).mockResolvedValue({
            transactionId: 101, batchId: 2, excelRow: 3, reason: 'Negociação lançada incorretamente na carteira',
            reversedAt: '2026-11-10T12:00:00Z',
        })
        await setup()
        expect(screen.queryByRole('button', { name: 'Excluir compra de 10 PETR4 de 01/09/2026' })).toBeNull()
        fireEvent.click(await screen.findByRole('button', { name: 'Estornar compra de 10 PETR4 de 01/09/2026' }))
        await waitFor(() => expect(reverseB3Transaction).toHaveBeenCalledWith(101, 'Negociação lançada incorretamente na carteira'))
        expect(vi.mocked(window.prompt)).toHaveBeenCalledWith(expect.stringContaining('compra de 10 PETR4 em 01/09/2026'), '')
        expect(vi.mocked(window.confirm)).toHaveBeenCalledWith(expect.stringContaining('compra de 10 PETR4 de 01/09/2026'))
        await screen.findByText(/Operação B3 estornada com registro de auditoria/)
        await screen.findByText(/importação B3, linha 3/)
    } finally {
        window.confirm = oldConfirm
        window.prompt = oldPrompt
    }
})

it('IM-035: exporta apenas as transações da carteira consultada, sem IDs internos', async () => {
    vi.mocked(findTransactionHistory).mockResolvedValue(history(99))
    await setup()
    const exportButton = await screen.findByRole('button', { name: 'Exportar transações (CSV)' })
    await waitFor(() => expect((exportButton as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(exportButton)
    await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1))
    expect(downloadCsv).toHaveBeenCalledWith(
        expect.stringMatching(/^transacoes-principal-\d{4}-\d{2}-\d{2}\.csv$/),
        ['Data', 'Ativo', 'Tipo', 'Corretora', 'Quantidade', 'Preço unitário', 'Valor total'],
        [['01/09/2026', 'PETR4', 'Compra', 'Corretora teste', '10', '25,00', '250,00']],
    )
})

it('IM-035: impede exportação de histórico vazio', async () => {
    await setup()
    const exportButton = await screen.findByRole('button', { name: 'Exportar transações (CSV)' })
    expect((exportButton as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(exportButton)
    expect(downloadCsv).not.toHaveBeenCalled()
})


it('IM-035: cancelamento de exclusão manual não modifica os lançamentos', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    vi.mocked(findTransactionHistory).mockResolvedValue(history(191))
    await setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir compra de 10 PETR4 de 01/09/2026' }))
    expect(confirm).toHaveBeenCalled()
    expect(deleteManualTransaction).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Excluir compra de 10 PETR4 de 01/09/2026' })).toBeTruthy()
    confirm.mockRestore()
})

it('IM-035: falha ao excluir preserva o registro e mostra indisponibilidade', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(findTransactionHistory).mockResolvedValue(history(192))
    vi.mocked(deleteManualTransaction).mockRejectedValue(new Error('Falha de conexão'))
    await setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir compra de 10 PETR4 de 01/09/2026' }))
    expect(await screen.findByText('Não foi possível excluir a transação.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Excluir compra de 10 PETR4 de 01/09/2026' })).toBeTruthy()
    expect(findTransactionHistory).toHaveBeenCalledTimes(1)
    vi.mocked(window.confirm).mockRestore()
})

it('IM-035: estorno da B3 exige motivo suficiente antes de chamar o backend', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('curto')
    const confirm = vi.spyOn(window, 'confirm')
    vi.mocked(findTransactionHistory).mockResolvedValue(history(193, true))

    await setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Estornar compra de 10 PETR4 de 01/09/2026' }))
    expect(prompt).toHaveBeenCalled()
    expect(await screen.findByText('Informe um motivo de 10 a 500 caracteres para estornar.')).toBeTruthy()
    expect(confirm).not.toHaveBeenCalled()
    expect(reverseB3Transaction).not.toHaveBeenCalled()
    prompt.mockRestore()
    confirm.mockRestore()
})

it('IM-073 identifica WEGE3 localmente e exige confirmação documental sem nova busca', async () => {
    await setup()
    vi.mocked(searchInstruments).mockResolvedValueOnce({ items: [
        { ticker: 'WEGE3', name: 'WEG', type: 'STOCK', exchange: 'B3', assetId: 7, requiresReview: false, localOnly: true },
        { ticker: 'ETFF11', name: 'Fundo', type: 'ETF', exchange: 'B3', assetId: 8, requiresReview: false, localOnly: true },
    ], page: 1, hasNextPage: false, catalogUnavailable: true })
    fireEvent.change(screen.getByLabelText('Buscar ativo por ticker ou nome'), { target: { value: 'WEGE3' } })
    fireEvent.click(await screen.findByRole('button', { name: /WEGE3 — WEG/ }, { timeout: 5000 }))
    expect(screen.getByText(/Catálogo externo indisponível/)).toBeTruthy()
    expect(screen.queryByText(/ETFF11/)).toBeNull()
    const submit = screen.getByText('Registrar transação') as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/Confirmo na nota/))
    fireEvent.click(submit)
    await screen.findByText('Transação registrada com sucesso.')
    expect(createPurchase).toHaveBeenCalledWith(expect.objectContaining({ assetType: 'STOCK', expectedAssetId: 7,
        ticker: 'WEGE3', document: { name: 'WEG', confirmed: true } }))
    expect(searchInstruments).toHaveBeenCalledTimes(1)
}, 10000)

it('IM-073 cadastra manualmente sem consultar catálogo e invalida a confirmação ao editar', async () => {
    await setup()
    fireEvent.click(screen.getByText('Cadastrar ativo manualmente'))
    fireEvent.change(screen.getByLabelText('Ticker B3'), { target: { value: 'wege3' } })
    fireEvent.change(screen.getByLabelText('Nome do ativo'), { target: { value: 'WEG' } })
    const check = screen.getByLabelText(/Confirmo na nota/) as HTMLInputElement
    fireEvent.click(check)
    fireEvent.change(screen.getByLabelText('Nome do ativo'), { target: { value: 'WEG S.A.' } })
    expect(check.checked).toBe(false)
    fireEvent.click(check)
    fireEvent.click(screen.getByText('Registrar transação'))
    await screen.findByText('Transação registrada com sucesso.')
    expect(createPurchase).toHaveBeenCalledWith(expect.objectContaining({ assetType: 'STOCK',
        ticker: 'WEGE3', document: { name: 'WEG S.A.', confirmed: true } }))
    expect(searchInstruments).not.toHaveBeenCalled()
})

it('IM-073 envia aplicação com principal e contrato em uma única compra', async () => {
    await setup()
    const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    change('Classe da compra', 'FIXED_INCOME')
    change('Produto', 'CDB')
    change('Vencimento final', '2028-09-01')
    change('Emissor', 'Itaú')
    change('Liquidez', 'Diária')
    change('Identificador (opcional)', 'CDB-ITAU-001')
    change('Indexador', 'CDI_PERCENT')
    change('Percentual do CDI (%)', '103.5')
    change('Data', '2026-09-02')
    expect((screen.getByLabelText('Data de aplicação') as HTMLInputElement).value).toBe('2026-09-02')
    change('Valor aplicado (R$)', '1550.55')
    expect(screen.getByText('103,5% do CDI')).toBeTruthy()
    expect(screen.getByText('Diária')).toBeTruthy()
    expect(screen.getByText('CDB-ITAU-001')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/Confirmo pagamento único/))
    expect(screen.queryByLabelText('Quantidade')).toBeNull()
    fireEvent.click(screen.getByText('Registrar transação'))
    await screen.findByText('Transação registrada com sucesso.')
    expect(createPurchase).toHaveBeenCalledTimes(1)
    expect(createPurchase).toHaveBeenCalledWith(expect.objectContaining({ assetType: 'FIXED_INCOME',
        quantity: 1, unitPrice: 1550.55, transactionDate: '2026-09-02', brokerId: 1,
        terms: expect.objectContaining({ applicationId: expect.any(String), applicationDate: '2026-09-02',
            instrument: 'CDB', issuer: 'Itaú', liquidity: 'Diária', cdiPercent: 103.5, identifier: 'CDB-ITAU-001',
            dayCount: 'BUSINESS_252', maturityDate: '2028-09-01', bulletPaymentConfirmed: true }) }))
    expect(findAllAssets).not.toHaveBeenCalled()
    expect(searchInstruments).not.toHaveBeenCalled()
})

const full = { brokerId: 1, applicationDate: '2025-09-01', balance: 1100, gross: 1100, cost: 1000,
    earnings: 100, taxes: { ir: 17.5, iof: 0, net: 1082.5 }, remaining: 0, restriction: null, reference: 'total' }
it('IM-073 apresenta operações em reais sem expor frações nas linhas, ações ou confirmação', async () => {
    const info = { issuer: 'Banco Sul', rateType: 'PRE_FIXED', annualRate: 10, cdiPercent: null, maturityDate: '2027-09-01' }
    const partial = { ...trade, type: 'SELL' as const, quantity: '0.12345678', unitPrice: '1000.00000000', total: '123.46' }
    vi.mocked(findTransactionHistory).mockResolvedValue({ ...history(1), total: 4, items: [
        { ...partial, id: 4, fixedIncome: { ...info, instrument: 'LCI' }, fullRedemption: true },
        { ...partial, id: 3, fixedIncome: { ...info, instrument: 'LCA' }, fullRedemption: false },
        { ...trade, id: 2, fixedIncome: { ...info, instrument: 'CDB' } },
        trade,
    ] })
    render(<MemoryRouter><TransactionsPage /></MemoryRouter>)
    await screen.findByText('Principal')
    fireEvent.change(screen.getByLabelText('Selecione a carteira'), { target: { value: '1' } })
    await screen.findByText('Resgate total')
    for (const operation of ['Aplicação', 'Resgate parcial', 'Resgate total']) {
        const row = screen.getByText(operation).closest('tr')!
        expect(row.cells[4].textContent).toBe('—')
        expect(row.cells[5].textContent).toBe('—')
        expect(row.cells[6].textContent).toBe(operation === 'Aplicação' ? 'R$ 250,00' : 'R$ 123,46')
    }
    const stock = screen.getByText('Compra', { selector: 'span' }).closest('tr')!
    expect(stock.cells[4].textContent).toBe('10')
    expect(stock.cells[5].textContent).toBe('R$ 25,00')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
        fireEvent.click(screen.getByRole('button', { name: /Excluir resgate parcial de R\$ 123,46 em LCA Banco Sul/ }))
        expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Excluir o resgate parcial de R$ 123,46 em LCA Banco Sul'))
        expect(confirm).not.toHaveBeenCalledWith(expect.stringContaining('0,12345678'))
    } finally { confirm.mockRestore() }
})

it('IM-073 identifica aplicações do mesmo emissor e resgata o contrato escolhido em reais', async () => {
    vi.mocked(previewRedemption).mockResolvedValue(full)
    const fixedIncome = { instrument: 'CDB', issuer: 'Itaú', rateType: 'CDI_PERCENT', cdiPercent: 105,
        annualRate: null, maturityDate: '2027-10-01', liquidity: 'Diária', identifier: 'CDB-ITAU-001' }
    const option = { assetId: 7, ticker: 'CDB-INT7', name: 'CDB', type: 'FIXED_INCOME' as const, fixedIncome,
        quantityAtDate: 10, chronologicalLimit: 10 }
    vi.mocked(findTransactionHistory).mockResolvedValue({ ...history(1), items: [{ ...trade, assetTicker: option.ticker, fixedIncome }] })
    vi.mocked(findSaleOptions).mockResolvedValue([option, { ...option, assetId: 8, ticker: 'CDB-INT8',
        fixedIncome: { ...fixedIncome, cdiPercent: 110, identifier: 'CDB-ITAU-002' } }])
    await setup()
    expect(screen.getByText('CDB Itaú · 105% do CDI')).toBeTruthy()
    expect(screen.getByText('Liquidez diária · Vencimento 01/10/2027 · CDB-ITAU-001')).toBeTruthy()
    expect(screen.queryByText('CDB-INT7')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '+ Nova transação' }))
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'SELL' } })
    await screen.findByRole('option', { name: /110% do CDI.*CDB-ITAU-002/ })
    fireEvent.change(screen.getByLabelText('Posição para venda'), { target: { value: '8' } })
    expect(screen.getByText('CDB Itaú · 110% do CDI')).toBeTruthy()
    expect(screen.getByText('Liquidez diária · Vencimento 01/10/2027 · CDB-ITAU-002')).toBeTruthy()
    expect(screen.getByText('110% do CDI')).toBeTruthy()
    expect(screen.getByText('CDB-ITAU-002')).toBeTruthy()
    expect(screen.queryByLabelText('Quantidade')).toBeNull()
    expect(screen.queryByLabelText('Preço unitário')).toBeNull()
    await screen.findByText(/1\.082,50/)
    const broker = screen.getByLabelText('Corretora') as HTMLSelectElement
    expect(broker.disabled).toBe(true)
    expect(broker.value).toBe('1')
    fireEvent.click(screen.getByText('Confirmar resgate'))
    await screen.findByText('Resgate registrado com sucesso.')
    expect(confirmRedemption).toHaveBeenCalledWith({ portfolioId: 1, assetId: 8, total: true, amount: null,
        confirmResident: false, transactionDate: '2026-09-01' }, 'total')
    expect(createTransaction).not.toHaveBeenCalled()
})

it('IM-073 invalida a prévia ao editar o valor e exige perfil para calcular o líquido parcial', async () => {
    vi.mocked(findSaleOptions).mockResolvedValue([{ assetId: 7, ticker: 'INT', name: 'CDB', type: 'FIXED_INCOME',
        quantityAtDate: 1, chronologicalLimit: 1, fixedIncome: { instrument: 'CDB', issuer: 'Banco Sul',
            rateType: 'PRE_FIXED', annualRate: 10, cdiPercent: null, maturityDate: '2027-09-01' } }])
    vi.mocked(previewRedemption).mockImplementation(async request => {
        if (request.total) return full
        if (request.amount === '1200') return { ...full, restriction: 'Saldo insuficiente.', reference: null }
        return { ...full, gross: 440, cost: 400, earnings: 40, remaining: 660, reference: 'partial',
            taxes: request.confirmResident ? { ir: 7, iof: 0, net: 433 } : null }
    })
    await setup()
    const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    change('Corretora', '')
    change('Tipo', 'SELL')
    await screen.findByRole('option', { name: /CDB Banco Sul/ })
    change('Posição para venda', '7')
    await screen.findByText(/1\.082,50/)
    expect((screen.getByLabelText('Corretora') as HTMLSelectElement).value).toBe('1')
    const submit = screen.getByText('Confirmar resgate') as HTMLButtonElement
    change('Tipo de resgate', 'partial')
    expect(submit.disabled).toBe(true)
    change('Valor bruto do resgate (R$)', '1200')
    await screen.findByText('Saldo insuficiente.')
    expect(submit.disabled).toBe(true)
    change('Valor bruto do resgate (R$)', '440')
    const profile = await screen.findByLabelText(/Confirmo que sou pessoa física/)
    expect(submit.disabled).toBe(true)
    fireEvent.click(profile)
    await screen.findByText(/433,00/)
    expect(screen.getByText(/660,00/)).toBeTruthy()
    expect(screen.getByText('IR').nextElementSibling?.textContent).toContain('7,00')
    expect(screen.getByText('IOF').nextElementSibling?.textContent).toContain('0,00')
    fireEvent.click(submit)
    await screen.findByText('Resgate registrado com sucesso.')
    expect(confirmRedemption).toHaveBeenCalledWith({ portfolioId: 1, assetId: 7, total: false, amount: '440',
        confirmResident: true, transactionDate: '2026-09-01' }, 'partial')
})

it('IM-073 alterna entre cripto e Tesouro sem enviar a seleção anterior', async () => {
    await setup()
    const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    change('Classe da compra', 'CRYPTO')
    change('Criptomoeda', 'ETH')
    change('Classe da compra', 'TREASURE')
    change('Produto', 'TESOURO_IPCA')
    change('Vencimento final', '2035-05-15')
    fireEvent.click(screen.getByText('Registrar transação'))
    await screen.findByText('Transação registrada com sucesso.')
    const request = vi.mocked(createPurchase).mock.calls[0][0]
    expect(request.assetType).toBe('TREASURE')
    expect(request.terms?.instrument).toBe('TESOURO_IPCA')
    expect(request.ticker).toBeUndefined()
    expect(findAllAssets).not.toHaveBeenCalled()
    expect(searchInstruments).not.toHaveBeenCalled()
})

it('IM-073 recolhe a carteira com histórico e preserva o formulário e o foco ao reabrir', async () => {
    vi.mocked(findTransactionHistory).mockResolvedValue(history(1))
    await setup()
    const open = screen.getByRole('button', { name: '+ Nova transação' })
    expect(open.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(open)
    expect(document.activeElement).toBe(screen.getByLabelText('Tipo'))
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '22' } })
    fireEvent.click(screen.getByRole('button', { name: 'Recolher cadastro' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Nova transação' }))
    expect((screen.getByLabelText('Quantidade') as HTMLInputElement).value).toBe('22')
    const search = screen.getByLabelText('Buscar ativo por ticker ou nome')
    search.focus()
    fireEvent.change(search, { target: { value: 'WEGE3' } })
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(document.activeElement).toBe(search)
    expect(open.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(document.activeElement).toBe(open)
    expect(open.getAttribute('aria-expanded')).toBe('false')
    expect(findTransactionHistory).toHaveBeenCalledTimes(1)
})

it('IM-073 abre a carteira vazia e mantém acesso à inclusão após atualizar o histórico', async () => {
    await setup()
    expect(screen.getByRole('button', { name: 'Recolher cadastro' })).toBeTruthy()
    vi.mocked(findTransactionHistory).mockResolvedValue(history(2))
    fireEvent.change(screen.getByLabelText('Classe da compra'), { target: { value: 'CRYPTO' } })
    fireEvent.change(screen.getByLabelText('Criptomoeda'), { target: { value: 'BTC' } })
    fireEvent.click(screen.getByText('Registrar transação'))
    await screen.findByText('1–1 de 1 registros')
    expect(document.activeElement).toBe(screen.getByLabelText('Tipo'))
    expect(screen.getByRole('button', { name: 'Recolher cadastro' })).toBeTruthy()
})

it('IM-073 pagina 1.000 lançamentos e exporta todos os filtrados com precisão e sem IDs', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ ...trade, id: 1000 - i,
        assetTicker: i % 2 ? 'VALE3' : 'PETR4', quantity: '1.00000001', unitPrice: '2.00000001', total: '2.0000000300000001' }))
    vi.mocked(findTransactionHistory).mockImplementation(async (_, filters, page, size) => {
        const found = rows.filter(t => t.assetTicker.includes(filters.search))
        return { page, size, total: found.length, items: found.slice((page - 1) * size, page * size) }
    })
    vi.mocked(exportTransactionHistory).mockResolvedValue(rows.filter(t => t.assetTicker === 'PETR4'))
    render(<MemoryRouter><TransactionsPage /></MemoryRouter>)
    await screen.findByText('Principal')
    const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    change('Selecione a carteira', '1')
    await screen.findByText('1–20 de 1.000 registros')
    expect(screen.getAllByRole('row')).toHaveLength(21)
    const next = screen.getByRole('button', { name: 'Próxima página' })
    next.focus()
    click('Próxima página')
    await screen.findByText('21–40 de 1.000 registros')
    expect(document.activeElement).toBe(next)
    const last = screen.getByRole('button', { name: 'Última página' })
    last.focus()
    click('Última página')
    await screen.findByText('981–1.000 de 1.000 registros')
    expect(document.activeElement).toBe(last)
    expect(last.getAttribute('aria-disabled')).toBe('true')
    click('Página anterior')
    await screen.findByText('961–980 de 1.000 registros')
    click('Primeira página')
    await screen.findByText('1–20 de 1.000 registros')
    const pageSize = screen.getByLabelText('Por página')
    pageSize.focus()
    change('Por página', '10')
    await screen.findByText('1–10 de 1.000 registros')
    expect(document.activeElement).toBe(pageSize)
    change('Ativo', 'PETR')
    change('Tipo de operação', 'BUY')
    change('Corretora do histórico', '1')
    change('De', '2026-08-30')
    change('Até', '2026-09-02')
    await screen.findByText('1–10 de 500 registros')
    click('Exportar transações (CSV)')
    await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1))
    expect(exportTransactionHistory).toHaveBeenCalledWith(1, { search: 'PETR', type: 'BUY', brokerId: '1',
        from: '2026-08-30', to: '2026-09-02' }, expect.any(AbortSignal))
    const csv = vi.mocked(downloadCsv).mock.calls[0][2]
    expect(csv).toHaveLength(500)
    expect(csv[499]).toEqual(['01/09/2026', 'PETR4', 'Compra', 'Corretora teste', '1,00000001', '2,00000001', '2,0000000300000001'])
    click('Limpar filtros')
    await screen.findByText('1–10 de 1.000 registros')
    expect(document.activeElement).toBe(screen.getByLabelText('Ativo'))
    change('De', '2026-09-02')
    change('Até', '2026-09-01')
    expect(screen.getByRole('alert').textContent).toMatch(/data inicial/)
}, 15000)
