import { expect, test, type Page } from '@playwright/test'

/**
 * V8: public marketplace (no login), cart → WhatsApp, floating contacts,
 * quick entry with TCGdex (API mocked for determinism; the live API is covered
 * by src/lib/tcgdex.live.test.ts), sealed products, listings and mixed trades.
 */
const boot = async (page: Page, path = '/') => {
  await page.goto(path)
  await page.waitForFunction(() => (document.getElementById('root')?.childElementCount ?? 0) > 0)
  await expect(page.getByRole('status', { name: 'Carregando Gimmy Cards' })).toHaveCount(0, { timeout: 90_000 })
}
const login = async (page: Page, who = 'Hebert', path = '/painel') => {
  await boot(page, `/entrar${path !== '/painel' ? `?voltar=${encodeURIComponent(path)}` : ''}`)
  await page.getByRole('button', { name: new RegExp(`^${who}`) }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/entrar'))
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
/** Captures window.open instead of leaving the site. */
const captureOpen = (page: Page) =>
  page.addInitScript(() => {
    ;(window as unknown as { __opened: string[] }).__opened = []
    window.open = ((url: string) => {
      ;(window as unknown as { __opened: string[] }).__opened.push(String(url))
      return { opener: null } as Window
    }) as typeof window.open
  })

// TCGdex mock: one Portuguese card with image, one set, no Pocket sets
const mockTcgdex = (page: Page, mode: 'ok' | 'offline' = 'ok') =>
  page.route('https://api.tcgdex.net/**', async (route) => {
    if (mode === 'offline') return route.abort('internetdisconnected')
    const path = new URL(route.request().url()).pathname
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/v2/pt/sets') return json([{ id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } }])
    if (path === '/v2/pt/series/tcgp') return json({ sets: [] })
    if (path === '/v2/pt/cards/sv03.5-150')
      return json({ id: 'sv03.5-150', localId: '150', name: 'Mewtwo', image: 'https://assets.tcgdex.net/pt/sv/sv03.5/150', category: 'Pokémon', set: { id: 'sv03.5', name: '151', cardCount: { official: 165 } } })
    if (path === '/v2/pt/cards/sv03.5-999') return route.fulfill({ status: 404, body: '{}' })
    return json([])
  })

test.describe('marketplace (public)', () => {
  test('visitor without login: search, filters, product page without internal data, cart and WhatsApp message', async ({ page }) => {
    await captureOpen(page)
    await boot(page, '/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('A carta que falta')
    await expect(page.getByRole('heading', { name: 'Em destaque' })).toBeVisible()
    await expect(page.getByText('Ambiente de demonstração').first()).toBeVisible() // demo is never presented as shared data
    await page.getByLabel('Buscar por Pokémon, carta ou coleção').fill('Rayquaza')
    await page.getByRole('button', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/\/catalogo\?q=Rayquaza/)
    await page.getByRole('link', { name: /Rayquaza VMAX/ }).first().click()
    await expect(page.getByRole('heading', { name: /Rayquaza VMAX/, level: 1 })).toBeVisible()
    await expect(page.getByText('Última unidade')).toBeVisible()
    for (const secret of [/custo/i, /lucro/i, /R\$\s?1\.900/]) await expect(page.locator('main')).not.toContainText(secret)
    await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
    await expect(page.getByRole('link', { name: /Carrinho, 1 item/ }).first()).toBeVisible()

    // sealed products have their own filters
    await page.goto('/selados')
    await page.getByRole('button', { name: 'Booster avulso', exact: true }).first().click()
    await expect(page).toHaveURL(/categoria=booster/)
    await page.getByRole('button', { name: /Adicionar Booster avulso Coroa Estelar ao carrinho/ }).click()

    await page.goto('/carrinho')
    const line = page.locator('li').filter({ hasText: 'Booster avulso Coroa Estelar' })
    await line.getByRole('button', { name: 'Aumentar' }).first().click()
    await expect(page.getByText('R$ 2.554,00')).toBeVisible() // 2490 + 2 × 32
    await expect(page.getByText('Os itens não ficam reservados e nada é cobrado pelo site.')).toBeVisible()
    await page.getByRole('button', { name: 'Solicitar pelo WhatsApp' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened.length)).toBe(1)
    const url = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened[0])
    expect(url.startsWith('https://wa.me/5541991321991?text=')).toBe(true)
    const msg = decodeURIComponent(url.split('?text=')[1]).split(String.fromCharCode(160)).join(' ')
    // demo build: the message is explicitly marked as a test, then the full order
    expect(msg).toBe(['*[TESTE · site de demonstração]*', 'Produtos e preços fictícios. Esta mensagem não é um pedido real.', '', 'Olá! Tenho interesse nestes produtos:', '', '1. *Rayquaza VMAX (Alt Art)* — R$ 2.490,00', 'Evolving Skies · 218/203 · ING · NM', '2. *2x Booster avulso Coroa Estelar* — 2 × R$ 32,00 = R$ 64,00', 'Coroa Estelar · PT-BR', '', '*Total: R$ 2.554,00*', 'Gostaria de combinar a compra!'].join('\n'))

    // opening WhatsApp registers nothing: still in stock and still in the catalog
    await page.goto('/catalogo?q=Rayquaza')
    await expect(page.getByRole('link', { name: /Rayquaza VMAX/ }).first()).toBeVisible()
  })

  test('unpublished listings and items without listing stay private; admin routes stay closed', async ({ page }) => {
    await boot(page, '/catalogo?q=Gardevoir')
    await expect(page.getByText('Nada encontrado com esses filtros.')).toBeVisible() // listing saved as hidden
    await page.goto('/catalogo?q=Umbreon')
    await expect(page.getByText('Nada encontrado com esses filtros.')).toBeVisible() // sold, never listed
    for (const p of ['/painel', '/estoque', '/anuncios', '/entrada-rapida']) {
      await page.goto(p)
      await expect(page).toHaveURL(/\/entrar/)
    }
  })

  test('floating contacts open WhatsApp and Instagram and close with Escape', async ({ page }) => {
    await boot(page, '/sorteios')
    for (const prize of ['Triple 30 anos', 'Box Pôster 30 anos', 'Box Binder 30 anos']) await expect(page.getByText(prize, { exact: true })).toBeVisible()
    const fab = page.getByRole('button', { name: 'Falar com a Gimmy Cards' })
    await fab.click()
    await expect(page.getByRole('link', { name: /WhatsApp/ }).last()).toHaveAttribute('href', 'https://wa.me/5541991321991')
    await expect(page.getByRole('link', { name: /Instagram/ }).last()).toHaveAttribute('href', 'https://www.instagram.com/gimmycards/')
    await page.keyboard.press('Escape')
    await expect(page.locator('#contact-menu')).toHaveCount(0)
    await expect(fab).toBeFocused()
  })

  test('no horizontal scroll from 320 to 1920 px, tablets in both orientations', async ({ page }) => {
    test.setTimeout(300_000)
    await boot(page, '/')
    for (const [w, h] of [[320, 700], [360, 780], [390, 844], [430, 932], [768, 1024], [1024, 768], [820, 1180], [1180, 820], [1280, 800], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h })
      for (const p of ['/', '/catalogo', '/selados', '/carrinho', '/sorteios']) {
        await page.goto(p)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await noOverflow(page)
      }
    }
  })
})

test.describe('admin V8', () => {
  test('quick entry: code → pick the version → condition, cost, quantity → stock (TCGdex mocked)', async ({ page }) => {
    await mockTcgdex(page)
    await login(page, 'Fabricio', '/entrada-rapida')
    await expect(page.getByRole('heading', { name: 'Entrada rápida' })).toBeVisible()
    await page.getByLabel('Código da carta').fill('sv03.5-150')
    await expect(page.getByText('Um resultado. Confira antes de seguir.')).toBeVisible()
    await expect(page.getByText('No estoque: 1')).toBeVisible() // already registered in the demo: same model is reused
    await page.locator('section[aria-label="Resultados da TCGdex"] li button').first().click()
    await expect(page.getByText('Confira a carta')).toBeVisible()
    await page.locator('label').filter({ hasText: 'Slightly Played' }).click()
    await expect(page.getByRole('radio', { name: /^SP/ })).toBeChecked()
    await page.getByLabel(/Custo de aquisição/).fill('31,90')
    await page.getByRole('button', { name: 'Aumentar quantidade' }).click()
    await page.getByLabel('Anunciar também no marketplace').uncheck() // stock only here (listing covered in v92.spec)
    await page.getByRole('button', { name: 'Cadastrar' }).click()
    await expect(page.getByText(/Mewtwo: 2 unidades cadastradas \(R\$\s63,80\)/)).toBeVisible()
    await page.getByRole('link', { name: 'Adicionar fotos' }).click()
    await expect(page.getByRole('heading', { name: 'Mewtwo ex' })).toBeVisible()
    await expect(page.getByText('3 unidades', { exact: true })).toBeVisible()
    await expect(page.getByText('R$ 31,90').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Adicionar fotos de #/ }).first()).toBeVisible()
  })

  test('quick entry: unknown code offers other languages and manual registration; offline shows a clear error', async ({ page }) => {
    await mockTcgdex(page)
    await login(page, 'Ana Diebs', '/entrada-rapida')
    await page.getByLabel('Código da carta').fill('sv03.5-999')
    await expect(page.getByText(/Nenhuma carta em português/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Buscar em inglês' })).toBeVisible()
    await page.getByRole('button', { name: 'Cadastro manual' }).click()
    await page.getByLabel('Nome da carta').fill('Pikachu Promo Gimmy')
    await page.getByLabel(/Custo de aquisição/).fill('0')
    await page.getByLabel('Anunciar também no marketplace').uncheck()
    await page.getByRole('button', { name: 'Cadastrar' }).click()
    await expect(page.getByText(/Pikachu Promo Gimmy: 1 unidade cadastrada/)).toBeVisible()

    await page.unroute('https://api.tcgdex.net/**')
    await mockTcgdex(page, 'offline')
    await page.getByLabel('Código da carta').fill('lugia')
    await page.getByRole('radio', { name: /Japonês/ }).click()
    await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible()
    await expect(page.getByText('Nada foi registrado.', { exact: false })).toBeVisible()
  })

  test('sealed product: register, publish with a public price, appears in the marketplace; cost stays private', async ({ page }) => {
    await login(page, 'Hebert', '/estoque/selado/novo')
    await page.getByLabel('Nome do produto').fill('Booster Box Destinos de Paldea')
    await page.locator('label').filter({ hasText: /^Booster Box$/ }).click()
    await page.getByLabel('Quantidade').fill('2')
    await page.getByLabel('Custo por unidade').fill('610')
    await page.getByLabel('Anunciar também no marketplace').uncheck() // listed later from the stock page (Anúncios flow)
    await page.getByRole('button', { name: 'Registrar produto' }).click()
    await expect(page.getByRole('heading', { name: 'Produto registrado' })).toBeVisible()
    await page.goto('/estoque?tipo=sealed&q=Destinos')
    await page.getByRole('link', { name: /Booster Box Destinos de Paldea/ }).first().click()
    await page.getByRole('button', { name: /Anunciar · 2 disponíveis/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Anunciar no marketplace' })
    await expect(dialog.getByText(/Custo interno das unidades disponíveis: R\$\s610,00/)).toBeVisible()
    await dialog.getByLabel('Preço anunciado').fill('799,90')
    await dialog.getByRole('button', { name: 'Salvar anúncio' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('No marketplace', { exact: true })).toBeVisible()
    await page.goto('/selados?q=Destinos')
    await page.getByRole('link', { name: /Booster Box Destinos de Paldea/ }).first().click()
    await expect(page.getByText('R$ 799,90').first()).toBeVisible()
    await expect(page.locator('main')).not.toContainText('610')
    // withdrawing the listing keeps the stock
    await page.goto('/anuncios')
    await page.locator('li').filter({ hasText: 'Destinos de Paldea' }).getByRole('button', { name: 'Retirar' }).click()
    await expect(page.locator('li').filter({ hasText: 'Destinos de Paldea' }).getByText('Oculto')).toBeVisible()
    await page.goto('/estoque?tipo=sealed&q=Destinos')
    await expect(page.getByRole('link', { name: /Booster Box Destinos de Paldea/ }).first()).toBeVisible()
  })

  test('mixed trade: a card for a sealed product plus cash received, cost basis from book cost', async ({ page }) => {
    await login(page, 'Fabricio', '/aquisicoes/troca')
    await page.getByLabel('Buscar no estoque').fill('Sylveon')
    await page.locator('label').filter({ hasText: 'Sylveon V' }).first().click()
    await page.getByLabel(/Valor negociado do que a Gimmy entrega/).fill('300')
    await page.getByRole('button', { name: /Continuar/ }).first().click()
    await page.getByRole('tab', { name: 'Produto selado' }).click()
    await page.getByRole('button', { name: 'Produto selado ainda não cadastrado' }).click()
    await page.getByLabel('Nome do produto').fill('ETB Coroa Estelar')
    await page.getByLabel('Valor negociado (cada)').fill('220')
    await page.getByLabel('Anunciar também no marketplace').uncheck()
    await page.getByRole('button', { name: /Continuar/ }).first().click()
    await page.getByRole('radio', { name: /A Gimmy recebe/ }).click()
    await page.getByLabel('Quanto a Gimmy recebe').fill('80')
    await page.getByRole('button', { name: /Continuar/ }).first().click()
    const review = page.getByRole('region', { name: /Revisar e confirmar/ })
    await expect(review.getByText('R$ 300,00')).toBeVisible() // negotiated, information only
    await expect(review.getByText('R$ 207,05').first()).toBeVisible() // book cost of Sylveon V
    await expect(review.getByText('R$ 127,05').first()).toBeVisible() // basis = 207,05 − 80
    await page.getByRole('button', { name: 'Confirmar troca' }).click()
    await expect(page.getByRole('heading', { name: 'Troca registrada' })).toBeVisible()
    await page.goto('/estoque?tipo=sealed&q=Coroa')
    await expect(page.getByRole('link', { name: /ETB Coroa Estelar/ }).first()).toBeVisible()
  })
})

test('mobile: marketplace bottom bar, filters sheet and quick entry @mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile layout only')
  await boot(page, '/catalogo')
  const bottom = page.getByRole('navigation', { name: 'Navegação inferior' })
  await expect(bottom.getByRole('link', { name: /Carrinho/ })).toBeVisible()
  await page.getByRole('button', { name: /Filtros/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Filtros' })
  await sheet.getByRole('button', { name: 'NM' }).click()
  await sheet.getByRole('button', { name: /Ver \d+ ite/ }).click()
  await expect(page).toHaveURL(/condicao=NM/)
  await noOverflow(page)
  await login(page, 'Hebert', '/entrada-rapida')
  await expect(page.getByLabel('Código da carta')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação inferior' }).getByRole('link', { name: 'Entrada' })).toBeVisible()
  await noOverflow(page)
})
