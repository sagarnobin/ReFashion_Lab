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
})
