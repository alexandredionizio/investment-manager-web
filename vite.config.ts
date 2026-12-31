import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { validateProduction } from './src/config/environment.ts'

export default defineConfig(({ mode }) => {
  if (mode !== 'development' && mode !== 'test') {
    validateProduction(loadEnv(mode, process.cwd(), 'VITE_'))
  }
  return { plugins: [react()] }
})
