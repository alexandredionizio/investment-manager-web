// Only validated reads are retained. A trace identifies a load, not a different data set.
export const DASHBOARD_TTL = 120_000
type Entry = { portfolio: number | null; expires: number; promise: Promise<unknown> }
const entries = new Map<string, Entry>()
let session: string | null = null
const listeners = new Set<(portfolio?: number) => void>()

export function clearDashboardCache() {
    entries.clear()
    session = null
}

function currentSession() {
    const token = localStorage.getItem('token')
    if (token !== session) {
        entries.clear()
        session = token
    }
    return token
}

export function invalidateDashboard(portfolio?: number, notify = true) {
    for (const [key, entry] of entries) {
        if (portfolio === undefined || entry.portfolio === portfolio) entries.delete(key)
    }
    if (notify) listeners.forEach(listener => listener(portfolio))
}

export function invalidatePortfolioList() {
    for (const [key, entry] of entries) {
        if (entry.portfolio === null) entries.delete(key)
    }
}

export function onDashboardChange(listener: (portfolio?: number) => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

function cacheKey(portfolio: number | null, resource: string, params: unknown[]) {
    return JSON.stringify([portfolio, resource, ...params])
}

export function dashboardFresh(portfolio: number, resource: string, ...params: unknown[]) {
    if (!currentSession()) return false
    const entry = entries.get(cacheKey(portfolio, resource, params))
    return !!entry && entry.expires > Date.now()
}

export function dashboardRead<T>(portfolio: number | null, resource: string,
    read: () => Promise<T>, ...params: unknown[]): Promise<T> {
    const owner = currentSession()
    if (!owner) return read()
    const key = cacheKey(portfolio, resource, params)
    const now = Date.now()
    const cached = entries.get(key)
    if (cached && cached.expires > now) return cached.promise as Promise<T>

    for (const [id, entry] of entries) {
        if (entry.expires <= now) entries.delete(id)
    }
    const promise: Promise<T> = read().then(value => {
        const entry = entries.get(key)
        if (currentSession() !== owner || entry?.promise !== promise) {
            throw new Error('Consulta substituída.')
        }
        entry.expires = Date.now() + DASHBOARD_TTL
        return value
    }).catch(error => {
        if (entries.get(key)?.promise === promise) entries.delete(key)
        throw error
    })
    entries.set(key, { portfolio, expires: Infinity, promise })
    return promise
}
