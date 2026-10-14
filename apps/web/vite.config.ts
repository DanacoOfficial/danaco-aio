import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Konfiguracja powłoki front (Danaco AiO). Proxy /api kieruje do backendu NestJS
// na 127.0.0.1:8091 (zgodnie z AppConfig.port). Dzięki temu ciasteczko sesji
// (aio_session) jest współdzielone same-origin w trybie dev.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8091',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
})
