import { defineConfig, devices } from '@playwright/test'

/**
 * GitHub Pages check: builds with base /gimmy-cards/ (demo mode) and serves
 * dist/ like GitHub Pages does (no SPA fallback except 404.html).
 * Run with: npm run test:pages
 */
export default defineConfig({
  testDir: 'tests/pages',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5190', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run build:pages && node scripts/serve-pages.mjs dist',
    url: 'http://localhost:5190/gimmy-cards/',
    reuseExistingServer: false,
    timeout: 300_000,
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', PORT: '5190' },
  },
})
