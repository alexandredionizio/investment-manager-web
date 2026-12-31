import { describe, expect, it } from 'vitest'
import { validateProduction } from './environment'

describe('Configuração pública de produção', () => {
    const api = 'https://app.example.test/api/v1'
    it('aceita uma API HTTPS e timeout opcional', () => {
        validateProduction({ VITE_API_URL: api })
        validateProduction({ VITE_API_URL: api + '/', VITE_API_TIMEOUT_MS: '60000' })
    })
    it.each(['', '/api/v1', 'http://app.example.test/api/v1', 'https://localhost/api/v1',
        'https://127.1/api/v1', 'https://[::1]/api/v1', 'https://a:b@app.example.test/api/v1',
        api + '?token=x', api + '#fragment', api + '/extra'])('bloqueia URL inválida %s', url => {
        expect(() => validateProduction({ VITE_API_URL: url })).toThrow('VITE_API_URL')
    })
    it('recusa variáveis adicionais e tempos inválidos', () => {
        expect(() => validateProduction({ VITE_API_URL: api, VITE_SECRET: 'fixture' })).toThrow('não autorizada')
        for (const timeout of ['-1', '0', 'NaN', '3.1', '2147483648']) {
            expect(() => validateProduction({ VITE_API_URL: api, VITE_API_TIMEOUT_MS: timeout })).toThrow('TIMEOUT')
        }
    })
})
