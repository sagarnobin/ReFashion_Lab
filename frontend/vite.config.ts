/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Read VITE_* vars from the repo-root .env shared with the backend.
  envDir: '..',
  server: {
    port: 5173,
    strictPort: true,
    // Used when VITE_API_URL is empty: same-origin /api calls go to FastAPI.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    env: { VITE_API_URL: '' },
  },
})
