import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // В dev-режиме /api и /media проксируются на Django: фронт и API на одном хосте,
  // поэтому CORS не нужен, а cookie устройства сохраняется.
  const target = env.VITE_PROXY_TARGET || 'http://localhost:8000'

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: {
        '/api': { target },
        '/media': { target },
      },
    },
  }
})
