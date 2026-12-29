import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const apiProxy = {
  // Forward /api requests to the Express backend during local development
  '/api': {
    target: 'http://127.0.0.1:5000',
    changeOrigin: true,
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    proxy: apiProxy,
  },
})
