import { clearDashboardCache } from './dashboardCache'
import { clearMarketTicker } from './marketTickerService'
import { clearSelectedPortfolioId } from './selectedPortfolio'

function clearLocalState() {
    clearDashboardCache()
    clearMarketTicker()
    clearSelectedPortfolioId()
}

export function clearSession() {
    clearLocalState()
    localStorage.removeItem('token')
}

export function sessionChanged(event: StorageEvent) {
    if (event.storageArea !== localStorage || (event.key !== 'token' && event.key !== null)) return
    clearLocalState()
    // Unmount data belonging to the previous login, including already rendered charts.
    window.location.replace(localStorage.getItem('token') ? '/dashboard' : '/login')
}
