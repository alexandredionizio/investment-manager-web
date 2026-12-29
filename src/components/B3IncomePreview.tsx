import '../pages/B3ImportPage.css'
import { useRef, useState } from 'react'
import { isAxiosError } from 'axios'
import { userFacingApiMessage } from '../utils/userFacingApiMessage'
import type { ChangeEvent, FormEvent } from 'react'
import { previewB3Incomes, reconcileB3Incomes, commitB3Incomes } from '../services/b3IncomeService'
import { findAllPortfolios } from '../services/portfolioService'
import type { PortfolioResponse } from '../types/portfolio'
import type { B3IncomePreviewResponse, B3IncomeReconciliationResponse, B3IncomeCommitResponse, B3IncomeCommitEntry } from '../types/b3Income'

import B3IncomeReview, { IncomeDetails } from './B3IncomeReview'
import { dateBR, importLimit, money, quantity, reviewRows } from '../utils/b3IncomeReview'

export default function B3IncomePreview() {
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<B3IncomePreviewResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [portfolios, setPortfolios] = useState<PortfolioResponse[]>([])
  const [portfolioId, setPortfolioId] = useState<number | null>(null)
  const [reconciled, setReconciled] = useState<B3IncomeReconciliationResponse | null>(null)
  const [reconciling, setReconciling] = useState(false)
  const [error, setError] = useState('')
  const [chosen, setChosen] = useState<Record<number, boolean>>({})
  const [reviews, setReviews] = useState<Record<number, string>>({})
  const [accepted, setAccepted] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [committed, setCommitted] = useState<B3IncomeCommitResponse | null>(null)
  const [commitError, setCommitError] = useState('')
  const [refreshWarning, setRefreshWarning] = useState('')
  const seq = useRef(0)

  function choose(e: ChangeEvent<HTMLInputElement>) {
    seq.current += 1
    setFile(e.target.files?.[0] ?? null)
    setReviews({}); setReconciling(false); setBusy(false)
    setResult(null)
    setReconciled(null)
    setChosen({}); setAccepted(false); setCommitted(null)
    setError('')
    setCommitError(''); setRefreshWarning('')
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!file || busy) return
    if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024) {
      setError('Envie um Excel .xlsx de até 10 MB.'); return
    }
    const current = ++seq.current
    setBusy(true); setReconciling(false); setError(''); setResult(null); setReconciled(null)
    setReviews({})
    setCommitError(''); setRefreshWarning('')
    try {
      const response = await previewB3Incomes(file)
      if (current === seq.current) {
        setResult(response)
        setReconciled(null)
        setChosen({}); setAccepted(false); setCommitted(null)
        try {
          const available = await findAllPortfolios()
          if (current === seq.current) setPortfolios(available)
        } catch {
          if (current === seq.current) setError('Não foi possível consultar as carteiras. Tente novamente.')
        }
      }
    } catch {
      if (current === seq.current) setError('Não foi possível ler o extrato de Movimentação. Confira o formato da planilha e tente novamente.')
    } finally {
      if (current === seq.current) setBusy(false)
    }
  }

  async function reconcile(next: Record<number, string> = reviews) {
    if (!file || portfolioId == null || reconciling || busy || !result) return
    const current = ++seq.current
    setReconciling(true)
    setError('')
    setCommitError(''); setRefreshWarning('')
    setChosen({}); setAccepted(false); setCommitted(null)
    try {
      const response = Object.values(next).some(Boolean) ? await reconcileB3Incomes(file, portfolioId, next)
        : await reconcileB3Incomes(file, portfolioId)
      if (current === seq.current) { setReconciled(response); setReviews(next) }
    } catch {
      if (current === seq.current) { setReconciled(null); setError('Não foi possível conciliar os proventos. Confira a carteira e tente novamente.') }
    } finally {
      if (current === seq.current) setReconciling(false)
    }
  }

  const review = reviewRows(result?.rows ?? [], reconciled?.rows ?? [], chosen)
  const selections: B3IncomeCommitEntry[] = review.filter(r => r.selected)
    .map(({ check: r }) => ({ excelRow: r.excelRow, confirmAmountDifference: r.status === 'REVIEW_AMOUNT',
      ...(reviews[r.excelRow] && { reviewedType: reviews[r.excelRow] }) }))
  const canCommit = !committing && !busy && !reconciling && accepted && !!file && portfolioId != null &&
    selections.length > 0 && selections.length <= importLimit

  async function commit() {
    if (!canCommit || !file || portfolioId == null) return
    const current = ++seq.current
    setCommitting(true); setError(''); setCommitted(null)
    setCommitError(''); setRefreshWarning('')
    try {
      const response = await commitB3Incomes(file, portfolioId, selections)
      if (current === seq.current) {
        setCommitted(response)
        setAccepted(false)
        setChosen({})
        try {
          const refreshed = await reconcileB3Incomes(file, portfolioId, reviews)
          if (current === seq.current) setReconciled(refreshed)
        } catch {
          if (current === seq.current) {
            setReconciled(null)
            setRefreshWarning('Os proventos foram importados, mas não foi possível atualizar a conferência. Confira os recebimentos na carteira antes de tentar importar novamente.')
          }
        }
      }
    } catch (failure) {
      if (current === seq.current) {
        const response = isAxiosError(failure) ? failure.response : undefined
        const message = response && response.status >= 400 && response.status < 500
          ? userFacingApiMessage(response.data?.message ?? response.data?.detail,
            'A importação foi rejeitada. Confira os ativos, os valores e os possíveis pagamentos duplicados.')
          : 'Não foi possível confirmar o resultado da importação. Confira os proventos da carteira e refaça a conferência antes de tentar novamente.'
        setCommitError(dateBR(message))
        setAccepted(false)
      }
    } finally {
      if (current === seq.current) setCommitting(false)
    }
  }

  return <section className="dashboard-card income-import" aria-labelledby="b3-income-heading" style={{ marginTop: '1.5rem' }}>
    <h2 id="b3-income-heading">Proventos Recebidos da B3</h2>
    <ol className="b3-income-steps" aria-label="Etapas da importação de proventos">
      <li className={result ? 'completed' : 'current'} aria-current={!result ? 'step' : undefined}>
        <span className="b3-income-step-icon" aria-hidden="true">{result ? '✓' : '1'}</span><span>Arquivo</span>
      </li>
      <li className={committed || canCommit ? 'completed' : result ? 'current' : 'upcoming'} aria-current={result && !committed && !canCommit ? 'step' : undefined}>
        <span className="b3-income-step-icon" aria-hidden="true">2</span><span>Conferência</span>
      </li>
      <li className={committed ? 'completed' : canCommit ? 'current' : 'upcoming'} aria-current={canCommit ? 'step' : undefined}>
        <span className="b3-income-step-icon" aria-hidden="true">{committed ? '✓' : '3'}</span><span>Confirmação</span>
      </li>
    </ol>
    <p>Envie a planilha de <strong>Movimentação</strong> da B3 para conferir os créditos. <strong>Nenhum provento será gravado nesta etapa.</strong></p>
    <form onSubmit={submit}>
      <label htmlFor="b3-income-file">Planilha de movimentação (.xlsx)</label>{' '}
      <input id="b3-income-file" type="file" accept=".xlsx" onChange={choose} disabled={committing} />
      <p className="b3-import-file-help">Excel (.xlsx), até 10 MB.</p>
      <button type="submit" disabled={!file || busy || committing || reconciling}>{busy ? 'Analisando...' : 'Pré-visualizar proventos recebidos'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div>
      {!reconciled && <p>{quantity(result.incomeRows, 'provento identificado', 'proventos identificados')}</p>}
      {result.skippedRows > 0 && <div role="region" aria-label="Movimentações ignoradas da B3">
        <details className="b3-income-ignored">
        <summary>{quantity(result.skippedRows, 'movimento ignorado', 'movimentos ignorados')} · Ver detalhes</summary>
        <p>Estes eventos não são proventos reconhecidos. Nenhum lançamento automático foi realizado para eles.</p>
        {result.skippedDetails && result.skippedDetails.length > 0
          ? <div className="b3-income-table-scroll" role="region" aria-label="Detalhes dos movimentos ignorados" tabIndex={0}><table className="b3-table">
              <thead><tr><th>Linha</th><th>Movimentação</th><th>Motivo</th></tr></thead>
              <tbody>{result.skippedDetails.map(item => <tr key={item.lineNumber}>
                <td data-label="Linha">{item.lineNumber}</td><td data-label="Movimento">{item.movement}</td><td data-label="Motivo">{dateBR(item.reason)}</td>
              </tr>)}</tbody>
            </table></div>
          : <p>O detalhamento das linhas ignoradas não foi fornecido pela API. Confira a planilha original.</p>}
        </details>
      </div>}
      {!reconciled && <p className="b3-income-pending">Somente proventos com ativo cadastrado, dados válidos e sem suspeita de duplicidade podem ser importados. Usamos a data e o crédito líquido do extrato.</p>}
      <div style={{ margin: '1rem 0', display: 'flex', gap: '.75rem', alignItems: 'end', flexWrap: 'wrap' }}>
        <div><label htmlFor="b3-income-portfolio">Carteira de destino</label>
          <select id="b3-income-portfolio" disabled={committing || busy} value={portfolioId ?? ''} onChange={e => {
            seq.current += 1
            setError(''); setPortfolioId(e.target.value ? Number(e.target.value) : null)
            setReviews({}); setReconciling(false)
            setReconciled(null)
            setChosen({}); setAccepted(false); setCommitted(null)
            setCommitError(''); setRefreshWarning('')
          }}><option value="">Selecione a carteira</option>
            {portfolios.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <button type="button" disabled={portfolioId == null || busy || reconciling || committing} onClick={() => void reconcile()}>
          {reconciling ? 'Conferindo...' : 'Conferir ativos e duplicidades'}
        </button>
      </div>
      {reconciled && <div role="region" aria-label="Resultado da conciliação de proventos">
        <B3IncomeReview rows={review} total={result.totalRows} skipped={result.skippedRows}
          busy={committing || reconciling} chosen={chosen} select={next => { setChosen(next); setAccepted(false) }}
          reviews={reviews} revise={(id, type) => void reconcile({ ...reviews, [id]: type })}
          accepted={accepted} accept={setAccepted} canCommit={canCommit} commit={commit} />
      </div>}
      {commitError && <p role="alert">{commitError}</p>}
      {committed && <div role="status">
          <p>Importação concluída · {quantity(committed.imported, 'provento', 'proventos')} · Total creditado {money(committed.totalCredited)}.</p>
          <p><a href="/incomes">Ver proventos da carteira</a> · <a href="/dashboard">Ver indicadores atualizados</a></p>
        </div>}
      {refreshWarning && <p role="alert">{refreshWarning}</p>}
      <IncomeDetails items={result.rows} />
    </div>}
  </section>
}
