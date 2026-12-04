// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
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
