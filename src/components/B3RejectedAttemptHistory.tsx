import { useState } from 'react'
import api from '../services/api'
import { b3Pending, listB3RejectedAttempts, resolveB3RejectedAttempt, resolveB3RejectedRow } from '../services/b3ImportService'
import type { B3PendingReview, B3PreviewRow, B3RejectedAttempt } from '../types/b3Import'
import { userFacingApiMessage } from '../utils/userFacingApiMessage'

type Row = B3RejectedAttempt['rows'][number]
const date = (value?: string | null) => value ? value.split('-').reverse().join('/') : '—'
const number = (value: number, minimumFractionDigits = 0) => value?.toLocaleString('pt-BR', { minimumFractionDigits, maximumFractionDigits: 8 }) ?? '—'
const instant = (value: string) => new Date(value).toLocaleString('pt-BR')
const open = (row: Row) => row.resolutionStatus !== 'RESOLVED'
const selectable = (row: Row) => open(row) && !!row.trade && !row.trade.errors.length && !row.trade.warnings.length

function tradeText(trade: B3PreviewRow) {
  return `${trade.movementType} · ${number(trade.quantity)} × R$ ${number(trade.unitPrice, 2)}`
}

function Attempt({ attempt, rows, portfolioId, refresh }: {
  attempt: B3RejectedAttempt
  rows: Row[]
  portfolioId: number
  refresh: (message: string) => Promise<void>
}) {
  const [lines, setLines] = useState<number[]>([])
  const [review, setReview] = useState<B3PendingReview | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const { id } = attempt
  const available = rows.filter(selectable).map(r => r.excelRow)
  const archived = attempt.rows.length ? attempt.rows.every(row => !open(row)) : attempt.resolutionStatus === 'RESOLVED'
  const count = rows.filter(open).length
  const legacy = rows.some(row => open(row) && !row.trade)
  const single = lines.length === 1 ? lines[0] : undefined
  const select = (next: number[]) => {
    setLines(next)
    setReview(null)
    setConfirmed(false)
    setError('')
    setMessage('')
    setNote('')
  }
  const run = async (label: string, action: () => Promise<void>) => {
    if (busy) return
    setBusy(label)
    setError('')
    setMessage('')
    setConfirmed(false)
    setReview(null)
    try {
      await action()
    } catch (err) {
      const raw = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setError(userFacingApiMessage(raw, 'Não foi possível concluir. Atualize as pendências e confira a origem antes de tentar novamente.'))
    } finally {
      setBusy('')
    }
  }
  const preview = async () => {
    const result = await b3Pending(api, portfolioId).preview(id, lines)
    setReview(result)
  }
  const register = async () => {
    const unresolved = await b3Pending(api, portfolioId).register(id, lines)
    setMessage(unresolved.length ? 'Sem identificação segura para ' + unresolved.join(', ') : 'Cadastros conferidos.')
    await preview()
  }
  const resolve = async () => {
    if (!window.confirm('Confirma que a correção foi reimportada? O histórico será preservado.')) return
    await run('Verificando o vínculo…', async () => {
      if (single !== undefined) await resolveB3RejectedRow(api, portfolioId, id, single, note.trim())
      else if (!attempt.rows.length) await resolveB3RejectedAttempt(api, portfolioId, id, note.trim())
      await refresh('Conferência registrada.')
    })
  }
  const blocked = new Map(review?.blocked.map(item => [item.excelRow, item.reason]))
  const ready = new Set(review?.eligible.map(item => item.excelRow))
  return <article className="pending-attempt">
    <header>
      <div><strong>{attempt.fileName}</strong><small>{instant(attempt.rejectedAt)}</small></div>
      <span className="income-status" data-tone={archived ? 'ok' : 'review'}>
        {archived ? 'Arquivada' : rows.length ? `${count} ${count === 1 ? 'pendente' : 'pendentes'} em exibição` : 'Pendente'}
      </span>
    </header>
    <p>{attempt.reason}</p>
    {attempt.resolutionNote && <p>{attempt.resolutionNote} {attempt.resolvedAt && instant(attempt.resolvedAt)}</p>}
    {legacy && <div className="b3-income-pending">
      <strong>Dados antigos incompletos</strong>
      <p>Para recuperar essas linhas, selecione o Excel original. O conteúdo será verificado antes de vincular negociações já importadas. Nenhuma operação será criada.</p>
      <label>Recuperar dados do arquivo original
        <input type="file" accept=".xlsx" disabled={!!busy} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void run('Verificando o arquivo…', async () => {
            const count = await b3Pending(api, portfolioId).restore(id, file)
            await refresh(`Arquivo verificado. Linhas conciliadas na carteira — ${count}.`)
          })
        }}/>
      </label>
    </div>}
    {available.length > 0 && <div className="b3-income-selection-actions">
      <label className="income-check">
        <input type="checkbox" checked={lines.length === available.length} disabled={!!busy}
          onChange={event => select(event.target.checked ? available : [])}/>
        Selecionar todas as linhas disponíveis ({available.length})
      </label>
      <span>{lines.length} {lines.length === 1 ? 'selecionada' : 'selecionadas'}</span>
    </div>}
    {rows.length > 0 && <div className="b3-income-table-scroll">
      <table className="b3-table income-review pending-table">
        <thead><tr><th>Linha</th><th>Ativo</th><th>Data do negócio</th><th>Corretora</th><th>Situação</th><th>Motivo original e conferência</th></tr></thead>
        <tbody>{rows.map(row => {
          const line = row.excelRow
          const trade = row.trade
          const checked = lines.includes(line)
          const status = !open(row) ? 'Resolvida' : ready.has(line) ? 'Apta' : blocked.has(line) ? 'Em revisão' : 'Pendente'
          return <tr key={line} className={checked ? 'is-selected' : ''}>
            <td><label className="income-check">
              {selectable(row) && <input type="checkbox" aria-label={`Selecionar linha ${line}`} checked={checked}
                disabled={!!busy} onChange={() => select(checked ? lines.filter(n => n !== line) : [...lines, line])}/>}
              Linha {line}</label></td>
            <td><strong>{row.ticker || trade?.ticker || '—'}</strong></td>
            <td data-label="Data">{date(trade?.tradeDate)}</td>
            <td data-label="Corretora">{trade?.institution || '—'}</td>
            <td><span className="income-status" data-tone={!open(row) || ready.has(line) ? 'ok' : 'review'}>{status}</span>
              {row.reversed && <small>Negociação estornada</small>}</td>
            <td><span>{row.reason}</span>
              {trade && <small>{tradeText(trade)}</small>}
              {blocked.has(line) && <strong className="pending-block">{blocked.get(line)}</strong>}
              {row.resolutionNote && <small>{row.resolutionNote}</small>}
              {row.resolvedAt && <small>{instant(row.resolvedAt)}{row.transactionId ? ' · Negociação vinculada' : ''}</small>}
            </td>
          </tr>
        })}</tbody>
      </table>
    </div>}
    {available.length > 0 && <div className="b3-income-selection-actions">
      <button type="button" disabled={!!busy || !lines.length} onClick={() => void run('Conferindo operações…', preview)}>Ver prévia</button>
      <button type="button" disabled={!!busy || !lines.length} onClick={() => void run('Conferindo cadastros…', register)}>Cadastrar ativos e corretoras confirmados</button>
    </div>}
    {busy && <p role="status">{busy}</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {review && <div className="income-confirm">
      <strong>Prévia do reprocessamento</strong>
      <p>{review.eligible.length} {review.eligible.length === 1 ? 'apta' : 'aptas'} para importar · {review.blocked.length} em revisão</p>
      {review.blocked.length > 0 && <p>Confira os motivos na tabela. As linhas em revisão permanecerão pendentes.</p>}
      {review.eligible.length > 0 && <>
        <ul>{review.eligible.map(row => <li key={row.excelRow}>Linha {row.excelRow} · {date(row.tradeDate)} · <b>{row.ticker}</b> · {row.institution} · {tradeText(row)} · Total R$ {number(row.totalValue, 2)}</li>)}</ul>
        <label className="income-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>
          Conferi a prévia e autorizo importar somente as negociações aptas.</label>
        <button type="button" disabled={!confirmed || !!busy} onClick={() => void run('Reprocessando…', async () => {
          const result = await b3Pending(api, portfolioId).commit(id, review)
          await refresh(result.importedRows === 1 ? 'Uma negociação importada. Histórico atualizado.' : `${result.importedRows} negociações importadas. Histórico atualizado.`)
        })}>Confirmar reprocessamento</button>
      </>}
    </div>}
    {!archived && (single !== undefined || !attempt.rows.length) && <details>
      <summary>Conferir correção já importada</summary>
      <p>É necessário comprovar a correção em lote posterior.</p>
      <label>Motivo da resolução {single ? `da linha ${single}` : 'da tentativa'}
        <input type="text" value={note} maxLength={1000} onChange={event => setNote(event.target.value)}/></label>
      <button type="button" disabled={!!busy || note.trim().length < 10} onClick={() => void resolve()}>
        {single ? `Arquivar linha ${single} após conferência` : 'Arquivar tentativa após conferência'}
      </button>
    </details>}
  </article>
}

export default function B3RejectedAttemptHistory({ portfolioId, portfolioName }: { portfolioId: number; portfolioName?: string }) {
  const [attempts, setAttempts] = useState<B3RejectedAttempt[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const [ticker, setTicker] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const load = async (message = '', reconcile = false) => {
    if (loading) return
    setLoading(true)
    setError('')
    setAttempts(null)
    setNotice(message)
    try {
      if (reconcile) {
        const count = await b3Pending(api, portfolioId).reconcile()
        setNotice(`Linhas vinculadas a negociações posteriores — ${count}.`)
      }
      setAttempts(await listB3RejectedAttempts(api, portfolioId))
    } catch {
      setError('Não foi possível consultar as pendências. Verifique a conexão e tente novamente.')
    } finally {
      setLoading(false)
    }
  }
  const search = ticker.trim().toUpperCase()
  const filtered = attempts?.flatMap(attempt => {
    const matches = (value?: string) => !status || status === (value ?? 'OPEN')
    const rows = attempt.rows.filter(row => matches(row.resolutionStatus) &&
      (row.ticker ?? row.trade?.ticker ?? '').toUpperCase().includes(search))
    return rows.length || (!attempt.rows.length && !search && matches(attempt.resolutionStatus))
      ? [{ attempt, rows }] : []
  })
  const total = filtered?.reduce((sum, item) => sum + item.rows.length, 0)
  return <div role="region" aria-label="Histórico de importações rejeitadas">
    <div className="pending-filters">
      <label>Situação<select aria-label="Situação" value={status} onChange={e => setStatus(e.target.value)}>
        <option value="">Todas</option><option value="OPEN">Pendentes</option><option value="RESOLVED">Resolvidas</option>
      </select></label>
      <label>Ativo<input type="search" value={ticker} placeholder="Código do ativo" onChange={e => setTicker(e.target.value)}/></label>
      <button type="button" disabled={loading} onClick={() => void load()}>
        {loading ? 'Consultando…' : attempts ? 'Atualizar rejeições' : 'Consultar rejeições'}
      </button>
      {!!attempts?.length && <button className="pending-secondary" type="button" disabled={loading}
        onClick={() => void load('', true)}>Conciliar com lotes posteriores</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p className="b3-income-pending" role="status">{notice}</p>}
    {filtered && (filtered.length === 0 ? <p role="status">{attempts?.length
      ? 'Nenhum resultado para esses filtros.' : 'Nenhuma pendência encontrada nesta carteira.'}</p> :
      <>
        <h3>{portfolioName} · {total} {total === 1 ? 'linha' : 'linhas'} em {filtered.length} {filtered.length === 1 ? 'tentativa' : 'tentativas'}</h3>
        {filtered.map(({ attempt, rows }) => <Attempt key={`${attempt.id}:${search}:${status}`} attempt={attempt}
          rows={rows} portfolioId={portfolioId} refresh={load} />)}
      </>)}
  </div>
}
