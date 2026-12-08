/**
 * The site published under https://lorenzo-or7.github.io/gimmy-cards/ :
 * assets, internal links, deep links and refresh must all stay under the
 * /gimmy-cards/ base path (GitHub Pages serves only static files).
 */
import { expect, test, type Page, type Response } from '@playwright/test'

const BASE = '/gimmy-cards/'

/** Records every same-origin request that failed or escaped the base path. */
function watch(page: Page) {
  const bad: string[] = []
  page.on('response', (r: Response) => {
    const u = new URL(r.url())
    if (u.origin !== 'http://localhost:5190') return
    if (!u.pathname.startsWith(BASE)) bad.push(`outside base: ${u.pathname}`)
    else if (r.status() >= 400 && r.request().resourceType() !== 'document') bad.push(`${r.status()} ${u.pathname}`)
  })
  return bad
}

test('home, catalog and product open under /gimmy-cards/ with every asset loading', async ({ page }) => {
  const bad = watch(page)
  await page.goto(BASE)
  await expect(page.getByText('Ambiente de demonstração').first()).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('img', { name: /Gimmy Cards/ }).first()).toBeVisible()
  // internal links keep the base path
  const hrefs = await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))
  expect(hrefs.length).toBeGreaterThan(3)
  // "/gimmy-cards", "/gimmy-cards#como-comprar" and "/gimmy-cards/..." all stay inside the site
  for (const h of hrefs) expect(h, 'link inside the base path').toMatch(/^\/gimmy-cards([/#?]|$)/)
  await page.locator(`a[href="${BASE}catalogo"]:visible`).first().click()
  await expect(page).toHaveURL(new RegExp(`${BASE}catalogo$`))
  await page.locator(`a[href^="${BASE}produto/"]:visible`).first().click()
  await expect(page).toHaveURL(new RegExp(`${BASE}produto/`))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // images really decoded (mascot / product art), none broken
  await page.waitForLoadState('networkidle')
  const broken = await page.locator('img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth === 0 && (i as HTMLImageElement).loading !== 'lazy').map((i) => (i as HTMLImageElement).src))
  expect(broken).toEqual([])
  expect(bad).toEqual([])
})

test('deep links and refresh work without a server fallback (404.html)', async ({ page }) => {
  const bad = watch(page)
  for (const path of ['catalogo', 'selados', 'sorteios', 'carrinho', 'privacidade']) {
    const res = await page.goto(BASE + path)
    // GitHub Pages answers unknown paths with 404.html; the app must still render the route
    expect([200, 404]).toContain(res?.status())
    await expect(page.locator('main, [role=main]').first()).toBeVisible({ timeout: 60_000 })
    await expect(page).toHaveURL(new RegExp(`${BASE}${path}$`))
    await page.reload()
    await expect(page).toHaveURL(new RegExp(`${BASE}${path}$`))
    await expect(page.locator('main, [role=main]').first()).toBeVisible({ timeout: 60_000 })
  }
  await expect(page.getByRole('heading', { name: /Sorteios|Carrinho|Privacidade|Selados|Catálogo|cartas/i }).first()).toBeVisible()
  expect(bad).toEqual([])
})

test('the private area redirects to the login inside the base path, and the demo login works', async ({ page }) => {
  const bad = watch(page)
  await page.goto(BASE + 'painel')
  await expect(page).toHaveURL(new RegExp(`${BASE}entrar`), { timeout: 60_000 })
  await page.getByRole('button', { name: /Hebert/ }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}painel$`))
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible({ timeout: 60_000 })
  await page.goto(BASE + 'aquisicoes/troca')
  await expect(page.getByRole('heading', { name: 'Registrar troca' })).toBeVisible({ timeout: 60_000 })
  expect(bad).toEqual([])
})

test('an unknown page shows the store "not found" page, not a blank screen', async ({ page }) => {
  const res = await page.goto(BASE + 'nao-existe')
  expect(res?.status()).toBe(404)
  await expect(page.getByText(/não encontrad/i).first()).toBeVisible({ timeout: 60_000 })
})
