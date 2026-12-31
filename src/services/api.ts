import axios from 'axios'
import { afterDashboardWrite } from './dashboardMutations'
import { clearDashboardCache } from './dashboardCache'
import { clearSession } from './session'

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL,
    timeout: Number(import.meta.env.VITE_API_TIMEOUT_MS) > 0 ? Number(import.meta.env.VITE_API_TIMEOUT_MS) : 60000,
})

api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token')

    if (token && !config.url?.startsWith('/auth/')) {
        config.headers.Authorization = `Bearer ${token}`
    }

    return config
})

api.interceptors.response.use(
    response => {
        if (response.status >= 200 && response.status < 300) afterDashboardWrite(response.config, response.data)
        return response
    },

    (error) => {
        const isLoginRequest = error.config?.url?.startsWith('/auth/')

        const sent = error.config?.headers?.Authorization
        const sameSession = !sent || sent === 'Bearer ' + localStorage.getItem('token')
        if (sameSession && error.response?.status === 403) clearDashboardCache()
        if (sameSession && error.response?.status === 401 && !isLoginRequest) {
            clearSession()
            window.location.href = '/login'
        }

        return Promise.reject(error)
    }
)

export default api
