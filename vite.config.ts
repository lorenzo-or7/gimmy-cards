/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

/**
 * Content-Security-Policy for the production build only (the dev server needs
 * inline HMR scripts). No inline scripts, no third-party code; photos and data
 * only from this site, the Supabase project and TCGdex (card search API + card images). frame-ancestors / HSTS must be
 * sent as HTTP headers by the host (see README).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://assets.tcgdex.net",
  "font-src 'self' data:",
  "connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co https://api.tcgdex.net",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')
const csp = (): Plugin => ({
  name: 'gimmy-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`,
    ),
})

export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/gimmy-cards/' : '/',
  plugins: [react(), tailwindcss(), csp()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: false },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          motion: ['motion'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
  test: {
    globals: false,
    include: ['src/**/*.test.{ts,tsx}', 'tests/db/**/*.test.ts'],
    environment: 'node',
    environmentMatchGlobs: [['src/**/*.test.tsx', 'jsdom']],
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
