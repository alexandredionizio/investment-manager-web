import type { B3IncomeRow, B3IncomeReconciliationResponse } from '../types/b3Income'
import type { B3ExpectedIncomeRow, B3ExpectedIncomeReconciliationResponse } from '../types/b3ExpectedIncome'

type Check = B3IncomeReconciliationResponse['rows'][number] | B3ExpectedIncomeReconciliationResponse['rows'][number]
export type Movement = B3IncomeRow | B3ExpectedIncomeRow
export const importLimit = 1000
export const quantity = (n: number, one: string, many: string) => n.toLocaleString('pt-BR') + ' ' + (n === 1 ? one : many)
export const selectionText = (n: number) => n ? quantity(n, 'registro selecionado', 'registros selecionados') : 'Nenhum registro selecionado'
export const dateBR = (text: string | null) => text?.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1') ?? '—'
export const payment = (item: Movement) => dateBR('paymentDate' in item ? item.paymentDate : item.expectedPaymentDate)
export const movement = (item: Movement) => 'movement' in item ? item.movement : item.eventType
export const amount = (item: Movement) => 'creditedAmount' in item ? item.creditedAmount : item.expectedNetAmount
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (value: number | null) => value == null ? '—' : currency.format(value)

// A conciliação fornece BigDecimal.toPlainString(). Alinhar escalas antes da soma
// preserva frações de centavo. O arredondamento ocorre só na exibição do total.
export function totalBRL(values: (string | number | null)[]) {
  let total = 0n, scale = 2
  for (const value of values) {
    if (value == null || !/^\d+(?:\.\d+)?$/.test(String(value))) return '—'
    const [integer, fraction = ''] = String(value).split('.')
    if (fraction.length > scale) {
      total *= 10n ** BigInt(fraction.length - scale)
      scale = fraction.length
    }
    total += BigInt(integer + fraction.padEnd(scale, '0'))
  }
  const divisor = 10n ** BigInt(scale - 2)
  const cents = (total + divisor / 2n) / divisor
  return currency.formatToParts(cents / 100n)
    .map(p => p.type === 'fraction' ? String(cents % 100n).padStart(2, '0') : p.value).join('')
}

export function reviewRows(items: Movement[], checks: Check[], chosen: Record<number, boolean>) {
  const originals = new Map(items.map(item => [item.excelRow, item]))
  return checks.map(check => {
    const item = originals.get(check.excelRow)
    const net = check.netAmount ?? (item ? amount(item) : null)
    const duplicate = check.status === 'POSSIBLE_DUPLICATE' || ('duplicate' in check && !!check.duplicate)
    const difference = check.status === 'REVIEW_AMOUNT'
    const selectable = !!item && net != null && check.assetId != null && !duplicate &&
      (check.status === 'READY' || difference)
    const selected = selectable && !!chosen[check.excelRow]
    const ready = selectable && (!difference || selected)
    const pending = !duplicate && !ready && (difference ||
      (check.classification === 'REVIEW' && check.assetClass === 'STOCK' && item?.type === 'REVIEW'))
    return { item, check, net, duplicate, difference, selectable, selected, ready, pending }
  })
}

export type Review = ReturnType<typeof reviewRows>
