import type { HistoryRow } from '../services/transactionService'
import { instrumentName, isFixedIncomeContract } from './fixedIncomeLabel'

export function historyDecimal(value: string, minimum = 0) {
    const [integer, fraction = ''] = value.split('.')
    const digits = fraction.replace(/0+$/, '').padEnd(minimum, '0')
    return BigInt(integer).toLocaleString('pt-BR') + (digits ? ',' + digits : '')
}

export function operationLabel(row: HistoryRow) {
    if (!isFixedIncomeContract(row.fixedIncome)) return row.type === 'BUY' ? 'Compra' : 'Venda'
    if (row.type === 'BUY') return 'Aplicação'
    if (row.fullRedemption == null) return 'Resgate'
    return row.fullRedemption ? 'Resgate total' : 'Resgate parcial'
}

export function operationDescription(row: HistoryRow, article = false) {
    const type = operationLabel(row).toLowerCase()
    const prefix = article ? (type.startsWith('resgate') ? 'o ' : 'a ') : ''
    const value = isFixedIncomeContract(row.fixedIncome)
        ? 'R$ ' + historyDecimal(row.total, 2) + ' em ' : historyDecimal(row.quantity) + ' '
    return prefix + type + ' de ' + value + instrumentName(row)
}
