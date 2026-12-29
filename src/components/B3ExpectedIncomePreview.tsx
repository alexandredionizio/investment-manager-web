import { useRef, useState } from 'react'
import { previewB3ExpectedIncomes, reconcileB3ExpectedIncomes, commitB3ExpectedIncomes } from '../services/b3ExpectedIncomeService'
import { findAllPortfolios } from '../services/portfolioService'
import type { PortfolioResponse } from '../types/portfolio'
import type { B3ExpectedIncomePreviewResponse, B3ExpectedIncomeReconciliationResponse, B3ExpectedIncomeCommitResponse } from '../types/b3ExpectedIncome'

import B3IncomeReview, { IncomeDetails } from './B3IncomeReview'
import { importLimit, money, quantity, reviewRows } from '../utils/b3IncomeReview'

export default function B3ExpectedIncomePreview() {
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<B3ExpectedIncomePreviewResponse | null>(null)
  const [portfolios, setPortfolios] = useState<PortfolioResponse[]>([])
  const [portfolioId, setPortfolioId] = useState<number | null>(null)
  const [reconciled, setReconciled] = useState<B3ExpectedIncomeReconciliationResponse | null>(null)
  const [chosen, setChosen] = useState<Record<number, boolean>>({})
  const [accepted, setAccepted] = useState(false)
  const [committed, setCommitted] = useState<B3ExpectedIncomeCommitResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const resetConfirmation = () => { setReconciled(null); setChosen({}); setAccepted(false); setCommitted(null) }
  const preview = async () => {
    if (!file || busy) return
    if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024) { setError('Envie um Excel .xlsx de até 10 MB.'); return }
    const current = ++generation.current
    setBusy(true); setError(''); setResult(null); resetConfirmation()
    try {
      const response = await previewB3ExpectedIncomes(file)
      if (generation.current !== current) return
      setResult(response)
      try { const p = await findAllPortfolios(); if (generation.current === current) setPortfolios(p) }
      catch { if (generation.current === current) setError('Não foi possível carregar as carteiras.') }
    } catch { if (generation.current === current) setError('Não foi possível conferir o arquivo Eventos. Confira o formato da planilha e tente novamente.') }
    finally { if (generation.current === current) setBusy(false) }
  }
  const reconcile = async () => {
    if (!file || portfolioId == null || busy) return
    const current = ++generation.current
    setBusy(true); setError(''); resetConfirmation()
    try { const data = await reconcileB3ExpectedIncomes(file, portfolioId); if (generation.current === current) setReconciled(data) }
    catch { if (generation.current === current) setError('Não foi possível conciliar os eventos previstos.') }
    finally { if (generation.current === current) setBusy(false) }
  }
  const review = reviewRows(result?.rows ?? [], reconciled?.rows ?? [], chosen)
  const rows = review.filter(r => r.selected).map(r => r.check.excelRow)
  const canCommit = !!file && portfolioId != null && accepted && rows.length > 0 && rows.length <= importLimit && !busy
  const commit = async () => {
    if (!canCommit || !file || portfolioId == null) return
    const current = ++generation.current
    setBusy(true); setError(''); setCommitted(null)
    try {
      const outcome = await commitB3ExpectedIncomes(file, portfolioId, rows)
      if (generation.current !== current) return
      setCommitted(outcome); setChosen({}); setAccepted(false)
      try {
        const updated = await reconcileB3ExpectedIncomes(file, portfolioId)
        if (generation.current === current) setReconciled(updated)
      } catch {
        if (generation.current === current) {
          setReconciled(null)
          setError('Previsões registradas. Não foi possível atualizar a conferência. Consulte a carteira antes de tentar novamente.')
        }
      }
    } catch {
      if (generation.current === current) {
        setAccepted(false)
        setError('Não foi possível confirmar a importação. Verifique o histórico antes de tentar novamente.')
      }
    }
    finally { if (generation.current === current) setBusy(false) }
  }
  return <section className="dashboard-card income-import" style={{ marginTop: '1.5rem' }} aria-labelledby="expected-income-heading">
    <h2 id="expected-income-heading">Proventos Previstos da B3</h2>
    <ol className="b3-income-steps" aria-label="Etapas da importação de proventos previstos">
      <li className={result ? 'completed' : 'current'} aria-current={!result ? 'step' : undefined}>
        <span className="b3-income-step-icon" aria-hidden="true">{result ? '✓' : '1'}</span><span>Arquivo</span>
      </li>
      <li className={result && !canCommit && !committed ? 'current' : (canCommit || committed) ? 'completed' : 'upcoming'} aria-current={result && !canCommit && !committed ? 'step' : undefined}>
        <span className="b3-income-step-icon" aria-hidden="true">{committed ? '✓' : '2'}</span><span>Conferência</span>
      </li>
      <li className={committed ? 'completed' : canCommit ? 'current' : 'upcoming'} aria-current={canCommit ? 'step' : undefined}>
        <span className="b3-income-step-icon" aria-hidden="true">{committed ? '✓' : '3'}</span><span>Confirmação</span>
      </li>
    </ol>
    <p>Envie a planilha de <strong>Eventos</strong> da B3. <strong>As previsões não geram créditos na carteira.</strong></p>
    <form onSubmit={e => { e.preventDefault(); void preview() }}>
      <label htmlFor="b3-expected-file">Planilha de Eventos (.xlsx)</label>
      <input id="b3-expected-file" type="file" accept=".xlsx" disabled={busy} onChange={e => {
        generation.current += 1; setFile(e.target.files?.[0] ?? null); setResult(null); resetConfirmation(); setError(''); setBusy(false)
      }} />
      <p className="b3-import-file-help">Excel (.xlsx), até 10 MB.</p>
      <button type="submit" disabled={!file || busy}>{busy ? 'Conferindo eventos...' : 'Pré-visualizar proventos previstos'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div role="region" aria-label="Prévia de proventos previstos">
      {!reconciled && <p>{quantity(result.recognizedRows, 'evento identificado', 'eventos identificados')} · {quantity(result.skippedRows, 'movimento ignorado', 'movimentos ignorados')}</p>}
      <div style={{ margin: '1rem 0', display: 'flex', gap: '.75rem', alignItems: 'end', flexWrap: 'wrap' }}>
        <div><label htmlFor="b3-expected-portfolio">Carteira de destino</label>
          <select id="b3-expected-portfolio" disabled={busy} value={portfolioId ?? ''} onChange={e => {
            generation.current += 1; setError(''); setPortfolioId(e.target.value ? Number(e.target.value) : null); resetConfirmation()
          }}><option value="">Selecione a carteira</option>{portfolios.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </div>
        <button type="button" disabled={portfolioId == null || busy} onClick={() => void reconcile()}>{busy ? 'Conferindo...' : 'Conferir ativos e duplicidades'}</button>
      </div>
      {reconciled && <div role="region" aria-label="Resultado da conciliação de eventos previstos">
        <B3IncomeReview expected rows={review} total={result.totalRows} skipped={result.skippedRows}
          busy={busy} chosen={chosen} select={next => { setChosen(next); setAccepted(false) }}
          accepted={accepted} accept={setAccepted} canCommit={canCommit} commit={commit} />
      </div>}
      {committed && <div role="status">
        <p>{committed.imported === 1 ? 'Previsão registrada' : 'Previsões registradas'} · {quantity(committed.imported, 'evento', 'eventos')} · Total previsto {money(committed.totalExpectedNet)}. Nenhum crédito foi lançado.</p>
        <p><a href="/incomes">Ver proventos da carteira</a> · <a href="/dashboard">Ver indicadores atualizados</a></p>
      </div>}
      <IncomeDetails items={result.rows} expected />
    </div>}
  </section>
}
