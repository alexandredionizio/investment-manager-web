import { memo } from 'react'
import { amount, dateBR, importLimit, money, movement, payment, quantity, selectionText, totalBRL } from '../utils/b3IncomeReview'
import type { Movement, Review } from '../utils/b3IncomeReview'
import '../pages/B3ImportPage.css'

const classes: Record<string, string> = { STOCK: 'Ação', FII: 'FII', ETF: 'ETF' }
const kinds: Record<string, string> = { DIVIDEND: 'Dividendo', JCP: 'JCP', FII_INCOME: 'Rendimento de FII' }

export const IncomeDetails = memo(function IncomeDetails({ items, expected = false }: { items: Movement[]; expected?: boolean }) {
  return <details className="b3-income-ignored">
    <summary>Detalhamento original da planilha ({items.length})</summary>
    <div className="b3-income-table-scroll" role="region" aria-label="Detalhamento dos proventos identificados" tabIndex={0}>
      <table className="b3-table income-details">
        <thead><tr><th>Linha</th><th>Produto B3</th><th>Movimento</th><th>{expected ? 'Previsão' : 'Pagamento'}</th>
          <th>Instituição</th><th>Quantidade</th><th>Preço unitário</th><th>{expected ? 'Líquido previsto' : 'Crédito líquido'}</th><th>Observações</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.excelRow}>
          <td data-label="Linha">{item.excelRow}</td><td data-label="Produto">{item.product}</td>
          <td data-label="Movimento">{movement(item)}</td><td data-label={expected ? 'Previsão' : 'Pagamento'}>{payment(item)}</td>
          <td data-label="Instituição">{item.institution}{'account' in item && item.account && <small>Conta {item.account}</small>}</td>
          <td data-label="Quantidade">{item.quantity?.toLocaleString('pt-BR', { maximumFractionDigits: 12 }) ?? '—'}</td>
          <td data-label="Preço unitário">{item.unitPrice?.toLocaleString('pt-BR', {
            style: 'currency', currency: 'BRL', maximumFractionDigits: 12 }) ?? '—'}</td>
          <td data-label={expected ? 'Líquido previsto' : 'Crédito líquido'}>{money(amount(item))}</td>
          <td data-label="Observações">{item.errors.map((s,i) => <p key={i} role="alert">{dateBR(s)}</p>)}
            {item.warnings.map((s,i) => <p key={i}>{dateBR(s)}</p>)}{!item.errors.length && !item.warnings.length && '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>
})

type Props = {
  rows: Review
  total: number
  skipped: number
  expected?: boolean
  busy: boolean
  chosen: Record<number, boolean>
  select: (next: Record<number, boolean>) => void
  reviews?: Record<number, string>
  revise?: (row: number, choice: string) => void
  accepted: boolean
  accept: (checked: boolean) => void
  canCommit: boolean
  commit: () => void
}

export default function B3IncomeReview({ rows, total, skipped, expected, busy, chosen, select,
  reviews, revise, accepted, accept, canCommit, commit }: Props) {
  const ready = rows.filter(r => r.ready)
  const blocked = rows.filter(r => !r.ready && !r.duplicate)
  const pending = blocked.filter(r => r.pending).length
  const duplicates = rows.length - ready.length - blocked.length
  const selected = ready.filter(r => r.selected)
  const any = rows.some(r => r.selectable)
  const count = selected.length
  const sum = totalBRL(selected.map(r => r.net))
  const collective = ready.filter(r => !r.difference)
  const metrics = [
    ['Movimentos', total, 'info'], ['Ignorados', skipped, 'info'], [expected ? 'Eventos' : 'Proventos', rows.length, 'info'],
    ['Aptos', ready.length, 'ok'], ['Bloqueados', blocked.length, 'blocked'],
    ['Possíveis duplicidades', duplicates, 'duplicate'], ['Selecionados', count, 'info'],
  ] as const
  return <>
    <div role="region" className="income-summary" aria-label="Resumo da conferência" aria-live="polite">
      <dl>{metrics.map(([label, value, tone]) =>
        <div key={label} data-tone={tone}><dt>{label}</dt><dd>{value.toLocaleString('pt-BR')}</dd></div>)}</dl>
      <div className="income-totals">
        <div data-tone="ok">{expected ? 'Valor líquido previsto apto' : 'Valor líquido apto para importação'}
          <strong>{totalBRL(ready.map(r => r.net))}</strong></div>
        <div data-tone="info">{expected ? 'Valor líquido previsto selecionado' : 'Valor líquido selecionado para importação'}
          <strong>{sum}</strong></div>
      </div>
      <p data-tone={pending ? 'review' : undefined}>{pending
        ? quantity(pending, 'revisão pendente', 'revisões pendentes') + ' entre os registros bloqueados.'
        : 'Nenhuma revisão pendente.'}</p>
    </div>
    {any && <div className="b3-income-selection-actions">
      <button type="button" disabled={busy} onClick={() => select(Object.fromEntries(
        collective.slice(0, importLimit).map(r => [r.check.excelRow, true])))}>Selecionar proventos prontos</button>
      <button type="button" disabled={busy || !count} onClick={() => select({})}>Limpar seleção</button>
      <span>{selectionText(count)} · Limite de 1.000 por importação.</span>
    </div>}
    {rows.some(r => r.difference) && <p>Diferenças exigem seleção individual. Ao selecionar a linha, você autoriza a baixa pelo crédito recebido.</p>}
    <div className="b3-income-table-scroll" role="region" aria-label="Conferência e seleção" tabIndex={0}>
      <table className="b3-table income-review">
        <thead><tr><th>Importar</th><th>Ativo</th><th>Movimento B3</th><th>Natureza</th>
          <th>{expected ? 'Previsão' : 'Pagamento'}<br />Valor líquido</th><th>Situação e pendências</th></tr></thead>
        <tbody>{rows.map(({ check: r, item, net, selected, selectable, duplicate, pending, difference, ready }) => {
          const id = r.excelRow
          const kind = 'resolvedType' in r ? r.resolvedType : 'suggestedType' in r ? r.suggestedType : null
          const canReview = revise && r.assetClass === 'STOCK' && !duplicate &&
            (r.classification === 'REVIEW' || r.classification === 'REVIEWED')
          const tone = duplicate ? 'duplicate' : ready ? 'ok' : pending ? 'review' : 'blocked'
          const status = duplicate ? 'Possível duplicidade' : difference ? selected ? 'Diferença autorizada' : 'Revisar diferença no valor'
            : ready ? 'Pronto para importar' : 'Bloqueado'
          return <tr key={id} className={selected ? 'is-selected' : ''}>
            <td>{selectable ? <label className="income-check">
              <input type="checkbox" aria-label={(expected ? 'Importar previsão linha ' : 'Importar linha ') + id}
                aria-describedby={difference ? 'difference-' + id : undefined}
                checked={selected} disabled={busy || (!selected && count >= importLimit)}
                onChange={e => select({ ...chosen, [id]: e.target.checked })} />
              <span>Linha {id}</span>
            </label> : <strong>Linha {id}</strong>}</td>
            <td><strong>{r.ticker ?? '—'}</strong><small>{r.unit && r.assetClass === 'STOCK' ? 'Unit' : classes[r.assetClass ?? ''] ?? 'Sem classe'}</small></td>
            <td data-label="Movimento B3">{item && movement(item)}</td>
            <td data-label="Natureza">{kinds[kind ?? ''] ?? 'Indefinida'}
              {r.classification === 'REVIEWED' && <small>Revisado</small>}
              {canReview && <label>Conforme comprovante
                <select aria-label={'Classificar linha ' + id} disabled={busy}
                  value={reviews?.[id] ?? ''} onChange={e => revise(id, e.target.value)}>
                  <option value="">Manter pendente</option><option value="DIVIDEND">Dividendo</option><option value="JCP">JCP</option>
                </select></label>}
            </td>
            <td data-label={expected ? 'Previsão' : 'Pagamento'}>{item && payment(item)}
              <strong className="income-net">{totalBRL([net])}</strong></td>
            <td><strong className="income-status" data-tone={tone}>{status}</strong>
              {pending && !difference && <small>Revisão pendente</small>}
              {'reason' in r && r.classification !== 'AUTO' && r.classification !== 'REVIEWED' && !duplicate && r.reason && <small>{dateBR(r.reason).replace('Rendimento de ação', r.unit ? 'Rendimento de unit' : 'Rendimento de ação')}</small>}
              {r.messages.map((message,i) => <small key={i}>{dateBR(message)}</small>)}
              {difference && 'expectedAmount' in r && <small id={'difference-' + id}>
                Previsão: {money(r.expectedAmount ?? null)} · Crédito efetivo: {totalBRL([net])}. Selecione para autorizar a diferença.
              </small>}
            </td>
          </tr>
        })}</tbody>
      </table>
    </div>
    {any && <div className="income-confirm">
      <strong>{selectionText(count)} · {expected ? 'Líquido previsto' : 'Crédito líquido'} {sum}</strong>
      <label className="income-check"><input type="checkbox" disabled={busy || !count} checked={accepted}
        onChange={e => accept(e.target.checked)} />
        <span>{expected ? 'Confirmo a importação dos eventos selecionados apenas como proventos previstos, sem registrar recebimentos.'
          : 'Confirmo os proventos recebidos selecionados, os valores creditados pela B3 e as diferenças autorizadas em relação às previsões.'}</span>
      </label>
      <button type="button" disabled={!canCommit} onClick={commit}>
        {busy ? 'Aguarde…' : !count ? 'Confirmar importação' : 'Confirmar importação de ' + (expected ? quantity(count, 'previsão', 'previsões') : quantity(count, 'provento', 'proventos'))}
      </button>
    </div>}
  </>
}
