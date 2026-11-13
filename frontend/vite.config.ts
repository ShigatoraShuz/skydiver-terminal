import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const api = process.env.TERMINAL_API_URL || 'http://127.0.0.1:8000'
const proxy = { '/api': api }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: '127.0.0.1', proxy, fs: { allow: [root] } },
  preview: { host: '127.0.0.1', proxy },
})

