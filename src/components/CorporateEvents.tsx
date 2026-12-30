import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { isAxiosError } from 'axios'
import type { PortfolioResponse } from '../types/portfolio'
import { dateBR, money } from '../utils/b3IncomeReview'
import { userFacingApiMessage } from '../utils/userFacingApiMessage'
import { applyEvent, audit, kinds, preview, reverse, statuses } from '../services/corporateEvents'
import type { Audit, EventRow, Review } from '../services/corporateEvents'
import './CorporateEvents.css'

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 8 })
const time = (date: string) => new Date(date).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const label = (v: number | null) => v == null ? '—' : number.format(v)
const statusKeys = Object.keys(statuses) as (keyof typeof statuses)[]

function Balance({ row }: { row: EventRow }) {
    return <div className="ce-balances">
        {(['before', 'after'] as const).map(side => {
            const state = row[side]
            return <section key={side}>
                <h4>{side === 'before' ? 'Antes do evento' : 'Após o evento'}</h4>
                {!state ? <p>{side === 'before' ? 'Base não comprovada' : 'Aguardando conferência'}</p> : <dl>
                    <div><dt>Quantidade</dt><dd>{label(state.quantity)}</dd></div>
                    <div><dt>Custo total</dt><dd>{money(state.cost)}</dd></div>
                    <div><dt>Preço médio</dt><dd>R$ {label(state.average)}</dd></div>
                </dl>}
            </section>
        })}
    </div>
}

function Editor({ row, busy, evaluate, confirm }: {
    row: EventRow, busy: boolean, evaluate: (draft: string) => Promise<boolean>, confirm: (draft: string) => void,
}) {
    const { source, review } = row
    const [kind, setKind] = useState(review.kind)
    const [checked, setChecked] = useState(false)
    const [draft, setDraft] = useState<string>()
    const [dirty, setDirty] = useState(false)
    const ratio = kind === 'SPLIT' || kind === 'GROUP'
    const valueLabel = kind === 'BONUS' ? 'Custo total atribuído (R$)' : kind === 'EXERCISE' ? 'Total pago (R$)' : 'Capital devolvido (R$)'
    const blocked = ['RIGHT', 'ASSIGNMENT', 'UNEXERCISED', 'UNKNOWN'].includes(source.detected) || row.status === 'DUPLICATE'
    const eligible = draft && row.status === 'READY' && row.token
    async function calculate(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const input = (name: string) => String(data.get(name) ?? '').trim()
        const decimal = (name: string) => input(name).replace(',', '.') || null
        const inputJson = JSON.stringify({
            line: source.line, kind, date: input('date') || null, origin: input('origin'), destination: input('destination'),
            document: input('document'), numerator: decimal('numerator'), denominator: decimal('denominator'),
            quantity: decimal('quantity'), amount: decimal('amount'),
        })
        setChecked(false)
        setDraft(undefined)
        if (await evaluate(inputJson)) { setDraft(inputJson); setDirty(false) }
    }
    const decimalField = (name: keyof Review, title: string) => <label>{title}
        <input name={name} inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,8})?" title="Informe um número sem separador de milhar"
            defaultValue={review[name] ?? ''} />
    </label>
    return <div className="ce-editor">
        <h3>Conferência de {review.origin || source.product} · Linha {source.line}</h3>
        <p>{source.description} · {source.product} · {source.institution || 'Instituição não informada'} · {dateBR(source.date)}
            {' · '}{source.direction === 'credito' ? 'Crédito' : source.direction === 'debito' ? 'Débito' : 'Sentido não informado'}
            {' · '}{label(source.quantity)} un.{source.value != null && ' · ' + money(source.value)}</p>
        {!blocked && <form onSubmit={calculate} onChange={() => { setDirty(true); setDraft(undefined); setChecked(false) }}>
            <fieldset disabled={busy}>
                <label>Natureza do evento
                    <select value={kind} disabled={source.detected !== 'UPDATE'}
                        onChange={e => setKind(e.target.value as Review['kind'])}>
                        {Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                    </select>
                </label>
                <label>Data efetiva<input name="date" type="date" defaultValue={review.date ?? ''} required /></label>
                <label>Ativo de origem<input name="origin" defaultValue={review.origin} maxLength={20} required /></label>
                {(kind === 'TICKER' || kind === 'MERGER') && <label>Ativo de destino
                    <input name="destination" defaultValue={review.destination} maxLength={20} /></label>}
                {kind !== 'TICKER' && decimalField('quantity', ratio ? 'Quantidade movimentada' : 'Quantidade')}
                {ratio && <>{decimalField('numerator', 'Fator · unidades novas')}{decimalField('denominator', 'Para cada (antigas)')}</>}
                {['BONUS', 'EXERCISE', 'AMORTIZATION'].includes(kind) && decimalField('amount', valueLabel)}
                <label className="ce-document">Referência documental
                    <input name="document" defaultValue={review.document} placeholder="Comunicado e data de publicação" maxLength={300} />
                </label>
            </fieldset>
            {kind === 'EXERCISE' && <p>Confirme apenas unidades integralizadas e já creditadas. Verifique se o exercício já foi lançado como compra.</p>}
            {kind === 'AMORTIZATION' && <p>Use somente para devolução de capital de FII sem redução de cotas ou crédito já registrado.</p>}
            {ratio && <p>Informe a diferença de unidades, sem sinal. O fator se aplica à posição inteira da carteira.</p>}
            <button disabled={busy}>Recalcular prévia</button>
        </form>}
        {!dirty && <><Balance row={row} /><p className="ce-note" data-tone={statuses[row.status][2]}>{row.reason}</p></>}
        {dirty && <p>Recalcule a prévia para conferir os novos dados.</p>}
        {eligible && <div className="ce-actions">
            <label className="income-check"><input type="checkbox" checked={checked} disabled={busy}
                onChange={e => setChecked(e.target.checked)} />Conferi o documento e os saldos de {review.origin}.</label>
            <button type="button" disabled={!checked || busy} onClick={() => confirm(draft)}>Confirmar evento</button>
        </div>}
    </div>
}

function Events({ id, busy, setBusy }: { id: number, busy: boolean, setBusy: (busy: boolean) => void }) {
    const [file, setFile] = useState<File>()
    const [rows, setRows] = useState<EventRow[]>()
    const [selected, select] = useState<number>()
    const [log, setLog] = useState<Audit[]>([])
    const [revision, refresh] = useState(0)
    const [message, notify] = useState('')
    const [error, fail] = useState('')
    const [auditError, setAuditError] = useState(false)
    const [reversing, setReversing] = useState<number>()
    const [reason, setReason] = useState('')
    const [ignored, setIgnored] = useState(0)
    const [filter, setFilter] = useState('')
    const [asset, setAsset] = useState('')
    const [kind, setKind] = useState('')
    const [page, setPage] = useState(0)
    const current = rows?.find(r => r.source.line === selected)
    const assetNames = (r: EventRow) => [r.review.origin || r.source.product, r.review.destination].filter(Boolean)
    const assets = [...new Set(rows?.flatMap(assetNames))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    const filtered = rows?.filter(r => (!filter || filter === r.status)
        && (!asset || assetNames(r).includes(asset)) && (!kind || r.review.kind === kind)) ?? []
    function changeFilter(set: (value: string) => void, value: string) {
        set(value)
        setPage(0)
        select(undefined)
    }
    useEffect(() => {
        const controller = new AbortController()
        audit(id, controller.signal).then(data => {
            if (!controller.signal.aborted) { setLog(data); setAuditError(false) }
        }).catch(() => { if (!controller.signal.aborted) setAuditError(true) })
        return () => controller.abort()
    }, [id, revision])
    function reset() {
        select(undefined); setRows(undefined); setPage(0); setFilter(''); setReversing(undefined); setReason('')
        setAsset(''); setKind(''); setIgnored(0)
    }
    async function run(action: () => Promise<void>) {
        if (busy) return false
        setBusy(true); fail(''); notify('')
        try {
            await action()
            return true
        } catch (ex) {
            fail(userFacingApiMessage(isAxiosError(ex) ? ex.response?.data?.message : null,
                'Não foi possível concluir. Confira o histórico antes de tentar novamente.'))
            return false
        } finally { setBusy(false) }
    }
    async function load() {
        if (!file) return
        const data = await preview(id, file)
        reset()
        setRows(data.rows)
        setIgnored(data.ignored)
    }
    async function change(action: () => Promise<void>, message: string) {
        await run(async () => {
            await action()
            reset()
            notify(message)
            refresh(n => n + 1)
            if (file) await load()
        })
    }
    return <>
        <div className="ce-file">
            <label>Planilha de Movimentação da B3 (.xlsx)
                <input type="file" accept=".xlsx" disabled={busy} onChange={e => {
                    reset(); notify(''); fail(''); setFile(e.target.files?.[0])
                }} /></label>
            <button disabled={busy || !file} onClick={() => run(load)}>Gerar prévia</button>
        </div>
        {busy && <p role="status">Processando…</p>}
        {error && <p className="ce-note" role="alert" data-tone="blocked">{error}</p>}
        {message && <p className="ce-note" role="status" data-tone="ok">{message}</p>}
        {rows && <p className="ce-ignored">Movimentações ignoradas <strong>{ignored.toLocaleString('pt-BR')}</strong>
            {' · '}Fora da conferência de eventos corporativos.</p>}
        {rows?.length === 0 && <p>Nenhum evento identificado nesta planilha.</p>}
        {!!rows?.length && <>
            <div className="income-summary"><dl>{statusKeys.map(key => <div key={key} data-tone={statuses[key][2]}>
                <dt>{statuses[key][1]}</dt><dd>{rows.filter(r => r.status === key).length}</dd>
            </div>)}</dl></div>
            <h3>Movimentações para conferência</h3>
            <div className="ce-heading">
                <label>Ativo<select value={asset} disabled={busy} onChange={e => changeFilter(setAsset, e.target.value)}>
                    <option value="">Todos</option>{assets.map(a => <option key={a}>{a}</option>)}
                </select></label>
                <label>Tipo de evento<select value={kind} disabled={busy} onChange={e => changeFilter(setKind, e.target.value)}>
                    <option value="">Todos</option>{Object.entries(kinds).map(([key, title]) =>
                        <option value={key} key={key}>{title}</option>)}
                </select></label>
                <label>Situação<select value={filter} disabled={busy} onChange={e => changeFilter(setFilter, e.target.value)}>
                    <option value="">Todas</option>{statusKeys.map(k => <option value={k} key={k}>{statuses[k][1]}</option>)}
                </select></label>
                <span aria-live="polite">{filtered.length} de {rows.length} na conferência</span>
            </div>
            {current && <Editor key={current.source.line} row={current} busy={busy}
                evaluate={draft => run(async () => {
                    const { rows: [next] } = await preview(id, file!, draft)
                    if (filter && next.status !== filter) setFilter('')
                    if (asset && !assetNames(next).includes(asset)) setAsset('')
                    if (kind && next.review.kind !== kind) setKind('')
                    setRows(rows.map(r => r === current ? next : r))
                })}
                confirm={draft => change(() => applyEvent(id, file!, draft, current.token!), 'Evento confirmado. Saldos atualizados.')} />}
            <div className="b3-income-table-scroll"><table className="b3-table income-review">
                <thead><tr><th>Linha / Data</th><th>Ativo / Evento</th><th>Quantidade</th><th>Situação</th><th>Conferência</th><th>Ação</th></tr></thead>
                <tbody>{filtered.slice(page * 20, page * 20 + 20).map(r => <tr key={r.source.line} className={current === r ? 'is-selected' : ''}>
                    <td data-label="Linha">{r.source.line}<small>{dateBR(r.review.date)}</small></td>
                    <td data-label="Ativo"><strong>{r.review.origin || r.source.product}</strong><small>{kinds[r.review.kind]}</small></td>
                    <td data-label="Quantidade">{label(r.review.quantity)}</td>
                    <td data-label="Situação"><span className="income-status" data-tone={statuses[r.status][2]}>{statuses[r.status][0]}</span></td>
                    <td data-label="Conferência">{r.reason}</td>
                    <td data-label="Ação"><button disabled={busy} aria-expanded={current === r} onClick={() => {
                        select(current === r ? undefined : r.source.line)
                        if (current !== r) requestAnimationFrame(() => document.querySelector('.ce-editor')?.scrollIntoView?.({ block: 'nearest' }))
                    }}>{current === r ? 'Fechar' : 'Revisar'}</button></td>
                </tr>)}</tbody>
            </table></div>
            {!filtered.length && <p>Nenhum evento corresponde aos filtros.</p>}
            {filtered.length > 20 && <div className="ce-actions"><button disabled={busy || !page} onClick={() => { select(undefined); setPage(page - 1) }}>Anterior</button>
                Página {page + 1} de {Math.ceil(filtered.length / 20)}
                <button disabled={busy || (page + 1) * 20 >= filtered.length} onClick={() => { select(undefined); setPage(page + 1) }}>Próxima</button></div>}
        </>}
        <h3>Histórico de eventos</h3>
        {auditError ? <p role="alert">Histórico indisponível. <button onClick={() => refresh(n => n + 1)}>Tentar novamente</button></p> :
            !log.length && <p>Nenhum evento confirmado nesta carteira.</p>}
        {!auditError && log.map(a => <details className="ce-audit" key={a.id}>
            <summary>{a.row.review.origin} · {kinds[a.row.review.kind]} · {dateBR(a.row.review.date)}
                <span className="income-status" data-tone={a.reversedAt ? 'duplicate' : 'ok'}>{a.reversedAt ? 'Estornado' : 'Aplicado'}</span></summary>
            <p>{a.fileName} · Linha {a.row.source.line} · {a.row.review.document} · Aplicado em {time(a.appliedAt)} (Brasília)</p>
            <Balance row={a.row} />
            {a.reversedAt ? <p>Estorno em {time(a.reversedAt)} (Brasília) · {a.reversalReason}</p> : reversing === a.id ?
                <div className="ce-actions"><label>Motivo do estorno<input maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /></label>
                    <button disabled={busy || reason.trim().length < 5} onClick={() => change(() => reverse(id, a.id, reason), 'Estorno registrado.')}>Confirmar estorno</button>
                    <button disabled={busy} onClick={() => setReversing(undefined)}>Cancelar</button></div> :
                <button disabled={busy} onClick={() => { setReversing(a.id); setReason('') }}>Estornar</button>}
        </details>)}
    </>
}

export default function CorporateEvents({ portfolios }: { portfolios: PortfolioResponse[] }) {
    const [chosen, choose] = useState<number>()
    const [busy, setBusy] = useState(false)
    const id = chosen ?? (portfolios.length === 1 ? portfolios[0].id : 0)
    return <div className="corporate-events">
        <h2>Eventos Corporativos</h2>
        <p>Confira as mudanças na posição antes de aplicá-las. Cada evento exige confirmação individual.</p>
        <label className="ce-portfolio">Carteira<select value={id || ''} disabled={busy} onChange={e => choose(Number(e.target.value))}>
            <option value="">Selecione uma carteira</option>
            {portfolios.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}
        </select></label>
        {!!id && <Events key={id} id={id} busy={busy} setBusy={setBusy} />}
    </div>
}
