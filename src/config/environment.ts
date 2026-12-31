export function validateProduction(env: Record<string, string>) {
    if (Object.keys(env).some(key => key !== 'VITE_API_URL' && key !== 'VITE_API_TIMEOUT_MS')) {
        throw new Error('Variável VITE_ não autorizada. Use apenas a URL pública e o timeout da API.')
    }

    const invalid = new Error('VITE_API_URL deve apontar para uma API HTTPS de produção em /api/v1.')
    const value = env.VITE_API_URL
    if (!value || !URL.canParse(value)) throw invalid
    const url = new URL(value)
    if (url.protocol !== 'https:' || !url.hostname.includes('.') ||
        /(^|\.)localhost\.?$|^(127\.|0\.)/i.test(url.hostname) ||
        (value !== url.origin + '/api/v1' && value !== url.origin + '/api/v1/')) throw invalid

    const timeout = env.VITE_API_TIMEOUT_MS
    if (timeout !== undefined && (!/^[1-9]\d*$/.test(timeout) || Number(timeout) > 2147483647)) {
        throw new Error('VITE_API_TIMEOUT_MS deve ser um inteiro positivo em milissegundos.')
    }
}
