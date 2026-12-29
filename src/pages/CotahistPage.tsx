import { useEffect, useRef, useState } from 'react'
import { isAxiosError } from 'axios'
import { notifyArchiveChange } from '../services/archiveChange'
import Header from '../components/Header'
import api from '../services/api'
import './CotahistPage.css'

const root = '/admin/cotahist'
const date = (s: string | null) => s ? s.split('-').reverse().join('/') : '—'
const time = (s: string) => new Date(s).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const number = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 10 })
type Summary = { first: string | null; last: string | null; sessions: number; expected: string | null; status: string; gaps: string[] }
type Version = { integrity: string; legacy: boolean; year: number; key: string; name: string; size: number; importedAt: string; active: boolean;
    assets: number; quotes: number; coverage: Summary; fileAvailable: boolean; sha256: string | null }
type Activity = { code: string;
    actor: number; severity: string; key?: string; sha256?: string; affected?: number; year: number; name: string; date: string; result: string; reason: string | null }
type Catalog = { currentYear?: number; versions: Version[]; limit: number; pending?: Job; history: Activity[]; lastCopies?: Activity[] }
type Comparison = { previous: Summary; proposed: Summary; addedDays: number; lostDays: string[]; added: number
    preserved: number; corrected: number; missing: number; conflicts: number; identified: string[]; absent: string[]
    verdict: string; changes: { symbol: string; date: string; kind: string; before: number | null; after: number | null }[] }
type Job = { verificationKey?: string; code?: string; expiresAt?: string; id: string; year: number; name: string; restore: boolean; phase: string; error?: string; preview?: Comparison }
const finished = ['Concluído', 'Cancelado', 'Falha', 'Informação', 'Expirada', 'Rejeitado', 'Divergência']

function Differences({ preview: p }: { preview: Comparison }) {
    const [symbol, setSymbol] = useState('')
    const [day, setDay] = useState('')
    const [page, setPage] = useState(0)
    const changes = p.changes.filter(c => (!symbol || c.symbol.includes(symbol)) && (!day || c.date === day))
    return <>
        <strong className="ch-status">{p.verdict}</strong>
        <p>Último pregão de {date(p.previous.last)} para {date(p.proposed.last)} · {p.addedDays} novos pregões</p>
        <p>{p.proposed.status} · {date(p.proposed.first)} a {date(p.proposed.last)} · {p.proposed.sessions} pregões</p>
        <div className="ch-metrics">
            {Object.entries({ Novas: p.added, Preservadas: p.preserved, Corrigidas: p.corrected, Ausentes: p.missing,
                Conflitos: p.conflicts }).map(([label, n]) => <div key={label}>{label}<b>{number(n)}</b></div>)}
        </div>
        {(p.lostDays.length > 0 || p.missing > 0) && <div className="ch-warning" role="alert">
            <strong>Atenção — Redução da cobertura histórica</strong>
            <p>{p.verdict === 'Importação bloqueada' ? 'Importação bloqueada. A proposta contém' : 'A restauração fará a carteira utilizar'} cotações até {date(p.proposed.last)}.</p>
            <p>A versão proposta tem {number(p.lostDays.length)} pregões e {number(p.missing)} cotações a menos na cobertura anterior.
                As versões ficam preservadas. A avaliação patrimonial e a rentabilidade podem ficar desatualizadas ou indisponíveis.</p>
            <Dates days={p.lostDays} />
        </div>}
        <Dates days={p.proposed.gaps} label="pregões ausentes" />
        {p.corrected > 0 && <p role="alert">As correções podem alterar a avaliação e a rentabilidade de períodos anteriores.</p>}
        <details><summary>Ativos identificados ({p.identified.length}) e ausentes ({p.absent.length})</summary>
            <p>Identificados · {p.identified.join(', ') || 'Nenhum'}</p><p>Ausentes · {p.absent.join(', ') || 'Nenhum'}</p>
        </details>
        <details><summary>Diferenças por ativo e data ({number(p.changes.length)})</summary>
            <div className="ch-actions">
                <label>Ativo<input value={symbol} onChange={e => { setSymbol(e.target.value.toUpperCase()); setPage(0) }} /></label>
                <label>Pregão<input type="date" value={day} onChange={e => { setDay(e.target.value); setPage(0) }} /></label>
            </div>
            <div className="ch-scroll" tabIndex={0}><table>
                <thead><tr><th>Ativo</th><th>Pregão</th><th>Alteração</th><th>Anterior</th><th>Proposta</th></tr></thead>
                <tbody>{changes.slice(page * 50, page * 50 + 50).map((c, i) => <tr key={i}>
                    <td>{c.symbol}</td><td>{date(c.date)}</td><td>{c.kind}</td>
                    <td>{c.before == null ? '—' : number(c.before)}</td><td>{c.after == null ? '—' : number(c.after)}</td>
                </tr>)}</tbody>
            </table></div>
            <div className="ch-actions"><button disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
                <span>{number(changes.length)} diferenças · página {page + 1}</span>
                <button disabled={changes.length <= (page + 1) * 50} onClick={() => setPage(page + 1)}>Próxima</button></div>
        </details>
    </>
}


const size = (n: number) => (n / 1048576).toLocaleString('pt-BR', {maximumFractionDigits: 2}) + ' MiB'
const status = (s?: Summary) => !s || s.status === 'Indisponível' ? 'Sem histórico disponível'
    : s.status === 'Histórico incompleto' ? 'Cobertura incompleta' : s.status
const reasons: Record<string, string> = {
    'Sem histórico disponível': 'Envie o ZIP anual para iniciar a cobertura.',
    'Atualizado': 'O histórico cobre os pregões esperados até agora.',
    'Desatualizado': 'Faltam pregões após o último fechamento disponível. Confira o arquivo anual na B3.',
    'Cobertura incompleta': 'Há lacunas entre os pregões esperados. Confira as datas e o arquivo anual.',
    'Aguardando publicação': 'O pregão de hoje está na janela de publicação configurada. Confira novamente mais tarde.',
}

function Dates({days, label = 'pregões afetados'}: {days: string[]; label?: string}) {
    if (!days.length) return null
    return <><p>{number(days.length)} {label} — {date(days[0])} a {date(days[days.length - 1])}</p>
        <details><summary>Visualizar todas as datas</summary>
            <ul className="ch-dates">{days.map(day => <li key={day}>{date(day)}</li>)}</ul>
        </details></>
}

function Overview({versions, locked, select}: { versions: Version[]; locked: boolean; select: (year: number) => void }) {
    const active = versions.filter(v => v.active)
    const count = new Map<number, number>()
    for (const v of versions) count.set(v.year, (count.get(v.year) ?? 0) + 1)
    if (!active.length) return null
    return <section><h2>Históricos por ano</h2>
        <p>Versões ativas · {active.length} anos · {number(active.reduce((n,v) => n + v.coverage.sessions,0))} pregões
            · {number(active.reduce((n,v) => n + v.quotes,0))} cotações</p>
        <div className="ch-scroll" tabIndex={0}><table className="ch-years">
            <thead><tr>{['Ano','Situação','Primeiro pregão','Último pregão','Pregões','Ativos','Cotações','Versões','Importação da ativa','Integridade'].map(x => <th key={x}>{x}</th>)}</tr></thead>
            <tbody>{active.map(v => <tr key={v.year}>
                <td><button className="ch-secondary" aria-label={'Consultar ' + v.year} disabled={locked} onClick={() => select(v.year)}>{v.year}</button></td>
                <td>{status(v.coverage)}</td><td>{date(v.coverage.first)}</td><td>{date(v.coverage.last)}</td>
                <td>{v.coverage.sessions}</td><td>{number(v.assets)}</td><td>{number(v.quotes)}</td>
                <td>{count.get(v.year)}</td><td>{time(v.importedAt)}</td><td>{v.integrity}</td>
            </tr>)}</tbody>
        </table></div>
    </section>
}

export default function CotahistPage() {
    const [data, setData] = useState<Catalog>()
    const [year, setYear] = useState<number>()
    const [file, setFile] = useState<File>()
    const [copy, setCopy] = useState<{ key: string; file: File }>()
    const [checking, setChecking] = useState<string>()
    const [job, setJob] = useState<Job>()
    const [busy, setBusy] = useState(false)
    const [progress, setProgress] = useState(0)
    const [accepted, setAccepted] = useState(false)
    const [error, setError] = useState('')
    const [version, reload] = useState(0)
    const panel = useRef<HTMLElement>(null)
    const input = useRef<HTMLInputElement>(null)
    const submitting = useRef(false)
    const locked = busy || !!job && !finished.includes(job.phase)
    const now = data?.currentYear ?? Number(new Date().toLocaleString('en-US', { year: 'numeric', timeZone: 'America/Sao_Paulo' }))
    const selected = year ?? now
    const versions = data?.versions.filter(v => v.year === selected) ?? []
    const history = data?.history.filter(h => h.year === selected) ?? []
    const active = versions.find(v => v.active)
    const current = active?.coverage

    function reset(next?: File) {
        setAccepted(false); setFile(next); setCopy(undefined); setChecking(undefined); setJob(undefined); setError('')
        if (input.current) input.current.value = ''
    }

    function select(y: number) {
        if (locked) return
        reset(); setYear(y)
        panel.current?.scrollIntoView?.({block: 'start'})
    }

    function failure(e: unknown) {
        const code = isAxiosError(e) && e.response?.status
        setAccepted(false)
        if (code === 401 || code === 403) {
            reset(); setData(undefined)
            setError(code === 403 ? 'Acesso restrito à administração.' : 'Sessão expirada. Entre novamente.')
        } else {
            setJob(undefined)
            setError(code === 409 || code === 404 ? 'Prévia indisponível ou operação pendente. Consulte o histórico novamente.'
                : 'Não foi possível concluir a operação. Confira a conexão e consulte o histórico antes de reenviar.')
        }
    }

    useEffect(() => {
        let live = true
        void api.get<Catalog>(root).then(r => {
            if (!live) return
            setData(r.data)
            if (r.data.pending) { reset(); setYear(r.data.pending.year); setJob(r.data.pending) }
        }).catch(e => { if (live) failure(e) })
        return () => { live = false }
    }, [version])

    useEffect(() => {
        if (job?.phase === 'Concluído' && !job.verificationKey && job.code !== 'VERIFIED') notifyArchiveChange()
    }, [job])

    useEffect(() => {
        if (!job || busy || finished.includes(job.phase)) return
        if (job.preview && !job.expiresAt) return
        let live = true
        const delay = job.preview ? Math.max(0, Date.parse(job.expiresAt!) - Date.now()) : 650
        const timer = window.setTimeout(() => {
            if (job.preview) setAccepted(false)
            void api.get<Job>(root + '/jobs/' + job.id).then(r => {
                if (!live) return
                setJob(r.data)
                if (finished.includes(r.data.phase)) reload(n => n + 1)
            }).catch(e => { if (live) failure(e) })
        }, Math.max(500, delay))
        return () => { live = false; window.clearTimeout(timer) }
    }, [job, busy])

    useEffect(() => {
        function sessionChanged(e: StorageEvent) {
            if (e.key === 'token' || e.key === null) window.location.reload()
        }
        window.addEventListener('storage', sessionChanged)
        return () => window.removeEventListener('storage', sessionChanged)
    }, [])

    async function perform(action: () => Promise<Job>, verificationKey?: string) {
        if (submitting.current) return
        submitting.current = true
        setChecking(verificationKey); setJob(undefined); setCopy(undefined)
        setBusy(true); setError(''); setAccepted(false); setProgress(0)
        try {
            const next = await action()
            setFile(undefined); setJob(next)
            if (finished.includes(next.phase)) reload(n => n + 1)
            if (!verificationKey) panel.current?.scrollIntoView?.({block:'start'})
        } catch (e) { failure(e) }
        finally { setBusy(false); submitting.current = false }
    }

    function zipError(zip?: File) {
        if (zip && !/\.zip$/i.test(zip.name)) return 'Extensão inválida. Selecione um arquivo ZIP.'
        if (zip && data && zip.size > data.limit) return 'O ZIP excede o limite de envio de ' + size(data.limit) + '.'
    }

    function upload(path: string, zip?: File, verificationKey?: string) {
        const issue = zipError(zip)
        if (issue) return setError(issue)
        void perform(async () => (await api.post<Job>(root + '/' + selected + path, zip, zip ? {
            params: { name: zip.name }, headers: { 'Content-Type': 'application/zip' }, timeout: 300000,
            onUploadProgress: e => setProgress(Math.round((e.progress ?? 0) * 100)),
        } : undefined)).data, verificationKey)
    }

    const target = checking ?? job?.verificationKey
    const sending = 'Enviando solicitação… ' + (progress ? progress + '%' : '')

    return <><Header /><main className="ch-page">
        <div className="im-page-heading"><h1>Histórico de mercado</h1>
            <p>Administração das cotações anuais da B3</p></div>
        {error && !target && <p role="alert">{error} <button onClick={() => { setError(''); reload(n => n + 1) }}>Consultar novamente</button></p>}
        {data && <>
            <Overview versions={data.versions} locked={locked} select={select} />
            <section ref={panel}>
                <div className="ch-actions">
                    <label>Ano de referência<select value={selected} disabled={locked} onChange={e => select(Number(e.target.value))}>
                        {Array.from({length: now - 1985}, (_,i) => now - i).map(y =>
                            <option key={y} value={y}>{y}{data.versions.some(v => v.year === y) ? ' · importado' : ''}</option>)}
                    </select></label>
                    <strong className={'ch-status ' + (current?.status === 'Atualizado' ? 'ok' : '')}>{status(current)}</strong>
                </div>
                <p>Último pregão disponível · {date(current?.last ?? null)} {current && <> / esperado · {date(current.expected)}</>}</p>
                <p>{reasons[status(current)]} Horário de São Paulo.</p>
                {active && current && <>
                    <div className="ch-metrics">
                        <div>Primeiro pregão<b>{date(current.first)}</b></div><div>Último pregão<b>{date(current.last)}</b></div>
                        <div>Pregões<b>{current.sessions}</b></div><div>Ativos processados<b>{active.assets}</b></div>
                        <div>Cotações<b>{number(active.quotes)}</b></div>
                    </div>
                    <p>{active.name} · {size(active.size)} · Importado em {time(active.importedAt)}</p>
                    {!active.fileAvailable && <p role="alert">ZIP indisponível. Somente as séries já armazenadas estão disponíveis.</p>}
                    <Dates days={current.gaps} label="pregões ausentes" />
                </>}
            </section>
            <section><h2>Atualizar COTAHIST</h2>
                <p><a href="https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/market-data/historico/mercado-a-vista/cotacoes-historicas/" target="_blank" rel="noreferrer">Baixar arquivo anual no site da B3 ↗</a></p>
                <div className="ch-actions">
                    <label className="ch-upload">Arquivo ZIP de até {size(data.limit)}
                        <input ref={input} type="file" accept=".zip" disabled={locked} onChange={e => reset(e.target.files?.[0])} />
                        <span>{file ? 'Substituir arquivo' : 'Selecionar arquivo'}</span></label>
                    {file && <><p>{file.name} · {size(file.size)} ({number(file.size)} bytes)</p>
                        <button className="ch-secondary" disabled={locked} onClick={() => reset()}>Remover arquivo</button></>}
                    <button disabled={locked || !file} onClick={() => upload('/preview', file)}>Gerar prévia</button>
                </div>
                {!target && <div role="status">
                    {busy ? sending :
                        job?.code === 'IDENTICAL' ? <div className="ch-info"><strong>Histórico já atualizado</strong>
                            <p>O arquivo selecionado é idêntico à versão atualmente ativa. Nenhuma atualização é necessária.</p></div>
                            : job && job.name + ' · ' + (job.code === 'VERIFIED' ? 'Integridade confirmada' : job.phase)}
                    {job?.code === 'DISCARDED' && <p>Prévia descartada. A versão ativa foi preservada.</p>}
                    {job?.code === 'KNOWN' && <p>{job.error}</p>}
                </div>}
                {!target && job?.error && !['DISCARDED','KNOWN'].includes(job.code ?? '') && <p role="alert">{job.error}</p>}
                {job?.preview && <>
                    <h3>{job.restore ? 'Prévia de restauração' : 'Prévia de importação'} · {job.year}</h3>
                    <Differences key={job.id} preview={job.preview} />
                    {job.expiresAt && <p>Validade da prévia até {time(job.expiresAt)}.</p>}
                    {job.preview.verdict !== 'Importação bloqueada' && <label className="ch-accept">
                        <input type="checkbox" disabled={busy} checked={accepted} onChange={e => setAccepted(e.target.checked)} />
                        <span>Conferi as diferenças e autorizo a troca da versão ativa.</span></label>}
                    <div className="ch-actions">
                        <button disabled={busy || !accepted} onClick={() => void perform(async () =>
                            (await api.post<Job>(root + '/jobs/' + job.id + '/confirm', { confirmed: true })).data)}>
                            {job.restore ? 'Confirmar restauração' : 'Confirmar importação'}</button>
                        <button className="ch-secondary" disabled={busy} onClick={() => void perform(async () =>
                            (await api.delete<Job>(root + '/jobs/' + job.id)).data)}>Descartar prévia</button>
                    </div>
                </>}
            </section>
            <section><h2>Histórico de versões · {selected}</h2>
                <p>Escolha a cópia original no cartão da versão que deseja verificar. A verificação mantém a versão ativa e as cotações.</p>
                {versions.map(v => {
                    const zip = copy?.key === v.key ? copy.file : undefined
                    const issue = zipError(zip)
                    const last = data.lastCopies?.find(h => h.year === v.year && h.key === v.key)
                    const label = 'Último pregão em ' + date(v.coverage.last) + ' · ' + number(v.size) + ' bytes · ' + number(v.quotes) + ' cotações'
                    return <article key={v.key} aria-label={label} className={v.active ? 'ch-current' : ''}>
                        <div className="ch-tags">
                            <strong className={'ch-status ' + (v.active ? 'ok' : 'neutral')}>{v.active ? 'Versão ativa' : 'Versão anterior'}</strong>
                            {v.legacy && <span className="ch-status neutral">Versão legada</span>}
                            <span className={'ch-status ' + (v.integrity === 'Integridade confirmada' ? 'ok' : '')}>{v.integrity}</span>
                        </div>
                        <h3>{label}</h3>
                        <p>{v.name} · Importado em {time(v.importedAt)}</p>
                        <p>Desde {date(v.coverage.first)} · {v.coverage.sessions} pregões · {v.assets} ativos</p>
                        <details><summary>Identificação do arquivo</summary>{v.sha256 ? 'SHA-256 · ' + v.sha256 : 'Versão legada sem hash confirmado'}</details>
                        <div className="ch-actions">
                            {v.fileAvailable && <button className="ch-secondary" disabled={locked}
                                onClick={() => upload('/verify/' + v.key, undefined, v.key)}>Verificar arquivo armazenado</button>}
                            {!v.active && <button className="ch-secondary" disabled={locked || !!v.sha256 && (!v.fileAvailable || v.integrity === 'Divergência')}
                                onClick={() => upload('/restore/' + v.key)}>Restaurar versão</button>}
                        </div>
                        <div className="ch-actions">
                            <label className="ch-upload">
                                <input type="file" accept=".zip" aria-label={'Selecionar cópia original · ' + label}
                                    disabled={locked} onChange={e => {
                                        const chosen = e.currentTarget.files?.[0]
                                        e.currentTarget.value = ''
                                        if (chosen) { reset(); setCopy({ key: v.key, file: chosen }) }
                                    }} />
                                <span>{zip ? 'Substituir cópia' : 'Selecionar cópia original'}</span>
                            </label>
                            {zip && <><p>{zip.name} · {number(zip.size)} bytes</p>
                                <button className="ch-secondary" disabled={locked} onClick={() => reset()}>Remover cópia</button></>}
                            <button disabled={locked || !zip || !!issue}
                                onClick={() => zip && upload('/verify/' + v.key, zip, v.key)}>Verificar cópia</button>
                        </div>
                        {issue && <p role="alert">{issue}</p>}
                        {target === v.key && (error || job?.error
                            ? <p className="ch-warning" role="alert">{error || job?.error}</p>
                            : <p role="status">{busy ? sending : job?.code === 'VERIFIED' ? 'Verificação concluída com sucesso.' : job?.phase}</p>)}
                        {last && <p className={'ch-event ' + last.severity}>
                            Última cópia externa · {time(last.date)} · {last.name} · {last.result}
                        </p>}
                    </article>
                })}
                {!active && <p>Nenhuma versão ativa para este ano.</p>}
            </section>
            <section><h2>Atividade recente · {selected}</h2>
                {!history.length ? <p>Nenhuma atividade administrativa registrada até o momento.</p> :
                    history.map((h,i) => <article key={i}>
                        <strong className={'ch-event ' + h.severity}>{h.severity === 'WARNING' ? 'Atenção · ' : h.severity === 'ERROR' ? 'Erro · ' : ''}{h.result}</strong>
                        <p>{time(h.date)} · Operador #{h.actor} · {h.name}</p>
                        <p>{h.reason} {h.affected != null && <>Registros afetados · {number(h.affected)}</>}</p>
                        {(h.key || h.sha256) && <details><summary>Referência da operação</summary>{h.key} {h.sha256}</details>}
                    </article>)}
            </section>
        </>}
    </main></>
}
