import type { AxiosRequestConfig } from 'axios'
import { invalidateDashboard, invalidatePortfolioList } from './dashboardCache'

let updates: BroadcastChannel | undefined
export function listenForPortfolioWrites() {
    if (typeof BroadcastChannel === 'undefined' || updates) return
    updates = new BroadcastChannel('investment-manager:portfolio-writes')
    updates.onmessage = ({ data }) => {
        if (data === 'portfolios') invalidatePortfolioList()
        if (data === null || Number.isSafeInteger(data)) invalidateDashboard(data ?? undefined)
    }
}

// Axios has already serialized JSON by the time a successful response arrives.
function portfolioOf(config: AxiosRequestConfig, url: URL, response: unknown): number | undefined {
    let data = config.data
    if (typeof data === 'string') {
        try { data = JSON.parse(data) } catch { data = null }
    }
    const id = Number(url.pathname.match(/\/portfolios\/(\d+)/)?.[1]
        ?? config.params?.portfolioId ?? url.searchParams.get('portfolioId')
        ?? (data instanceof FormData ? data.get('portfolioId') : data?.portfolioId)
        ?? (response as { portfolioId?: number } | null)?.portfolioId)
    return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export function afterDashboardWrite(config: AxiosRequestConfig, response: unknown) {
    if (!config.url || !['post', 'put', 'patch', 'delete'].includes(config.method ?? '')) return
    const url = new URL(config.url, window.location.origin)
    const path = url.pathname
    if (/\/portfolios(?:\/\d+(?:\/name)?)?$/.test(path)) {
        invalidatePortfolioList()
        updates?.postMessage('portfolios')
        if (config.method === 'delete') {
            const id = portfolioOf(config, url, response)
            invalidateDashboard(id, false)
            updates?.postMessage(id ?? null)
        }
        return
    }
    if (/\/(transactions|incomes)(?:\/purchases|\/redemptions|\/\d+)?$/.test(path)
        || /\/portfolios\/\d+\/(assets\/\d+\/valuation-contract|corporate-events\/(confirm|\d+\/reverse))$/.test(path)
        || /\/imports\/b3\/(?:.*\/)?(commit-partial|commit|reversals\/\d+)$/.test(path)) {
        const portfolio = portfolioOf(config, url, response)
        invalidateDashboard(portfolio)
        updates?.postMessage(portfolio ?? null)
    }
}
