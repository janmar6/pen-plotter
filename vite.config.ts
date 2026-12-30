import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/pen-plotter/' : '/',
  plugins: [react()],
  // Some tests draw whole pages, which takes a while on a busy computer.
  test: { testTimeout: 30_000 },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Only loaded when a photo is opened; finding it that late would reload the page.
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  server: {
    host: true,
    port: 5173,
    // Allow access via any hostname (LAN, container, reverse proxy) — not just localhost.
    allowedHosts: true,
    watch: {
      usePolling: process.env.CHOKIDAR_USEPOLLING === 'true',
    },
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: true,
  },
}))
