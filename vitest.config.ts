import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
    plugins: [react()],
    envDir: false,
    test: {
        environment: 'jsdom',
        env: { VITE_API_URL: 'http://127.0.0.1:1/api/v1', VITE_API_TIMEOUT_MS: '1000' },
    },
})
