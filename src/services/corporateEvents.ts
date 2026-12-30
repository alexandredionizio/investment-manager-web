import api from './api'

export const kinds = {
    SPLIT: 'Desdobramento', GROUP: 'Grupamento', BONUS: 'Bonificação', RIGHT: 'Direito de subscrição',
    ASSIGNMENT: 'Cessão de direitos', UNEXERCISED: 'Direitos não exercidos', SPINOFF: 'Cisão',
    EXERCISE: 'Exercício de subscrição', AMORTIZATION: 'Amortização', MERGER: 'Incorporação',
    TICKER: 'Alteração de ticker', UPDATE: 'Atualização', UNKNOWN: 'Não identificado',
}
export const statuses = {
    READY: ['Apto', 'Aptos', 'ok'], PENDING: ['Pendente', 'Pendentes', 'review'],
    INCOMPATIBLE: ['Incompatível', 'Incompatíveis', 'blocked'], DUPLICATE: ['Duplicado', 'Duplicados', 'duplicate'],
}
type Kind = keyof typeof kinds
type State = { quantity: number, cost: number, average: number }
export type Review = {
    line: number, kind: Kind, date: string | null, origin: string, destination: string,
    quantity: number | null, numerator: number | null, denominator: number | null, amount: number | null, document: string,
}
export type EventRow = {
    source: { line: number, product: string, description: string, institution: string, date: string | null,
        quantity: number | null, detected: Kind, direction: string, value: number | null },
    review: Review, before: State | null, after: State | null, token: string | null,
    status: keyof typeof statuses, reason: string,
}
export type Audit = { id: number, fileName: string, row: EventRow, appliedAt: string, reversedAt: string | null, reversalReason: string | null }

const url = (id: number) => '/portfolios/' + id + '/corporate-events'

function upload(file: File, review?: string) {
    const body = new FormData()
    body.append('file', file)
    if (review) body.append('review', review)
    return body
}

export async function preview(id: number, file: File, review?: string) {
    return (await api.post<{ rows: EventRow[], ignored: number }>(url(id) + '/preview', upload(file, review))).data
}

export async function applyEvent(id: number, file: File, review: string, token: string) {
    const body = upload(file, review)
    body.append('token', token)
    body.append('confirmed', 'true')
    await api.post(url(id) + '/confirm', body)
}

export async function audit(id: number, signal?: AbortSignal) {
    return (await api.get<Audit[]>(url(id), { signal })).data
}

export async function reverse(id: number, event: number, reason: string) {
    await api.post(url(id) + '/' + event + '/reverse', { reason, confirmed: true })
}
