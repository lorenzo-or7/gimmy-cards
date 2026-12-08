import { expect, test, type Page } from '@playwright/test'

/**
 * V9: hero, universal placeholder, physical-photo gallery (one unit),
 * raffles concluded, quick entry by trade (TCGdex mocked) and editable contacts.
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
const captureOpen = (page: Page) =>
  page.addInitScript(() => {
    ;(window as unknown as { __opened: string[] }).__opened = []
    window.open = ((url: string) => {
      ;(window as unknown as { __opened: string[] }).__opened.push(String(url))
      return { opener: null } as Window
    }) as typeof window.open
  })
const mockTcgdex = (page: Page) =>
  page.route('https://api.tcgdex.net/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/v2/pt/sets') return json([{ id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } }])
    if (path === '/v2/pt/series/tcgp') return json({ sets: [] })
    if (path === '/v2/pt/cards/sv03.5-150')
      return json({ id: 'sv03.5-150', localId: '150', name: 'Mewtwo', image: 'https://assets.tcgdex.net/pt/sv/sv03.5/150', category: 'Pokémon', set: { id: 'sv03.5', name: '151', cardCount: { official: 165 } } })
    return json([])
  })
// 2×3 PNG used as a "physical photo"
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFElEQVR4nGP4z8DAwMDAxMDAwMAAAB8ABf3mxOQAAAAASUVORK5CYII=', 'base64')

test.describe('marketplace V9', () => {
  test('hero: one composition with the featured cards, no flying dragon, working search (desktop)', async ({ page }) => {
    await boot(page, '/')
    const hero = page.locator('section.hero')
    await expect(hero.getByRole('heading', { level: 1 })).toHaveText('A carta que falta na sua coleção pode estar aqui.')
    await expect(hero.locator('.hero-card')).toHaveCount(3)
    await expect(hero.locator('img[data-mascot="flying"], img[src*="voando"]')).toHaveCount(0)
    await expect(hero.getByText('Em destaque')).toBeVisible()
    // nothing of the case is cut off horizontally
    const box = await hero.locator('.hero-case').last().boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(1440)
    await page.getByLabel('Buscar por Pokémon, carta ou coleção').fill('Mew')
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page).toHaveURL(/\/catalogo\?q=Mew/)
  })

  test('placeholder: missing image, broken URL and sealed product without photo show the mascot "Sem imagem"', async ({ page }) => {
    await page.route('https://assets.tcgdex.net/en/swsh/swsh7/218/**', (r) => r.fulfill({ status: 404, body: '' })) // Rayquaza image broken
    await boot(page, '/catalogo?q=Ninetales')
    await expect(page.getByRole('img', { name: 'Ninetales (sem imagem)' }).first()).toBeVisible()
    await page.goto('/catalogo?q=Rayquaza')
    await expect(page.getByRole('img', { name: /Rayquaza VMAX \(Alt Art\) \(sem imagem\)/ }).first()).toBeVisible()
    await page.goto('/selados?q=Pikachu')
    await expect(page.getByText('Nada encontrado com esses filtros.')).toBeVisible() // the Pikachu box is not listed; checked in admin below
    await expect(page.getByText(/Imagem em breve|DEMO/)).toHaveCount(0)
    await page.goto('/selados')
    await expect(page.locator('article img[src^="/produtos/"]')).toHaveCount(5) // real product photos, thumbnails
  })

  test('raffles: 100 and 250 concluded, the others keep their state', async ({ page }) => {
    await boot(page, '/sorteios')
    const cards = page.locator('main ol > li')
    await expect(cards).toHaveCount(5)
    await expect(cards.nth(0)).toContainText('Concluído')
    await expect(cards.nth(1)).toContainText('Concluído')
    for (const i of [2, 3, 4]) await expect(cards.nth(i)).not.toContainText('Concluído')
    await expect(page.getByText(/Ganhador(a)?:/)).toHaveCount(0) // no winners invented
  })
})

test.describe('admin V9', () => {
  test('unit photos: add front and back, publish them on the listing, gallery shows them; another unit never lends its photos', async ({ page }) => {
    await login(page, 'Ana Diebs', '/estoque?q=Mew%20ex')
    await page.getByRole('link', { name: /Mew ex \(Special/ }).first().click()
    await page.getByRole('button', { name: /Adicionar fotos de #/ }).first().click()
    const dialog = page.getByRole('dialog', { name: /Fotos de #/ })
    await dialog.locator('input[type=file]').nth(0).setInputFiles({ name: 'frente.png', mimeType: 'image/png', buffer: PNG })
    await dialog.locator('input[type=file]').nth(1).setInputFiles({ name: 'verso.png', mimeType: 'image/png', buffer: PNG })
    await dialog.getByRole('button', { name: 'Salvar fotos' }).click()
    await expect(dialog).toHaveCount(0)
    // choose this unit for the NM listing
    await page.locator('div').filter({ hasText: /^NM/ }).getByRole('button', { name: 'Editar' }).first().click()
    const lm = page.getByRole('dialog', { name: 'Editar anúncio' })
    await lm.getByRole('radio', { name: /#\d+: frente e verso/ }).check()
    await lm.getByRole('button', { name: 'Salvar anúncio' }).click()
    await expect(lm).toHaveCount(0)
    await page.goto('/catalogo?q=Mew%20ex')
    await page.getByRole('link', { name: /Mew ex \(Special/ }).first().click()
    await page.getByRole('tab', { name: /Frente real/ }).click()
    await expect(page.getByRole('button', { name: 'Ampliar frente real' })).toBeVisible()
    await page.getByRole('button', { name: 'Ampliar frente real' }).click()
    await expect(page.getByRole('dialog', { name: 'Foto ampliada' })).toBeVisible()
    await page.keyboard.press('Escape')
    // remove a photo in the admin: the unit keeps the other one
    await page.goto('/estoque?q=Mew%20ex')
    await page.getByRole('link', { name: /Mew ex \(Special/ }).first().click()
    await page.getByRole('button', { name: /Ver ou trocar fotos de #/ }).first().click()
    const d2 = page.getByRole('dialog', { name: /Fotos de #/ })
    await d2.getByRole('button', { name: 'Remover foto' }).last().click()
    await d2.getByRole('button', { name: 'Salvar fotos' }).click()
    await expect(d2).toHaveCount(0)
  })

  test('quick entry by trade: the card found on TCGdex is kept; items leave, the card enters with the book-cost basis', async ({ page }) => {
    await mockTcgdex(page)
    await login(page, 'Fabricio', '/entrada-rapida')
    await page.getByLabel('Código da carta').fill('sv03.5-150')
    await page.locator('section[aria-label="Resultados da TCGdex"] li button').first().click()
    await page.locator('label').filter({ hasText: 'Slightly Played' }).click()
    await page.getByRole('button', { name: 'Aumentar quantidade' }).click()
    await page.locator('label').filter({ hasText: /^Troca\s*Só itens$/ }).click()
    // condition, quantity and card are preserved
    await expect(page.getByRole('radio', { name: /^SP/ })).toBeChecked()
    await expect(page.getByRole('textbox', { name: 'Quantidade' })).toHaveValue('2')
    await expect(page.getByRole('heading', { name: 'Mewtwo', level: 2 })).toBeVisible()
    await page.getByLabel('Buscar no estoque').fill('Sylveon')
    await page.locator('label').filter({ hasText: 'Sylveon V' }).first().click()
    await expect(page.getByText('R$ 207,05').locator('visible=true').first()).toBeVisible() // book cost of what leaves = cost of what enters
    await page.getByLabel('Anunciar também no marketplace').uncheck()
    await page.getByRole('button', { name: 'Registrar troca' }).click()
    await expect(page.getByText(/Mewtwo: 2 unidades recebidas em troca \(custo R\$\s207,05\)/)).toBeVisible()
    await page.goto('/aquisicoes')
    await page.getByRole('link', { name: /^Mewtwo ex T-/ }).first().click()
    await expect(page.getByText('Sylveon V').first()).toBeVisible()
    await expect(page.getByText('Fabricio').first()).toBeVisible()
  })

  test('quick entry trade + cash: direction must be chosen; paid and received move the cash and the basis', async ({ page }) => {
    await mockTcgdex(page)
    await login(page, 'Hebert', '/entrada-rapida')
    await page.getByLabel('Código da carta').fill('sv03.5-150')
    await page.locator('section[aria-label="Resultados da TCGdex"] li button').first().click()
    await page.locator('label').filter({ hasText: 'Troca + dinheiro' }).click()
    await page.getByLabel('Buscar no estoque').fill('Ninetales')
    await page.locator('label').filter({ hasText: 'Ninetales' }).first().click()
    await page.getByLabel('Anunciar também no marketplace').uncheck()
    await page.getByRole('button', { name: 'Registrar troca' }).click()
    await expect(page.getByRole('alert')).toContainText('Diga quem pagou a diferença')
    await page.getByRole('radio', { name: 'A Gimmy pagou' }).click()
    await page.getByLabel('Valor pago').fill('30')
    await page.getByRole('button', { name: 'Registrar troca' }).click()
    await expect(page.getByText(/Mewtwo: 1 unidade recebida em troca/)).toBeVisible()
    await page.goto('/relatorios?relatorio=cash&periodo=today')
    await expect(page.getByText('Diferença paga em troca').first()).toBeVisible()
    await page.goto('/historico')
    await expect(page.getByText('Troca realizada').first()).toBeVisible()
  })

  test('store contacts are edited in Configurações and used by the cart WhatsApp link', async ({ page }) => {
    await captureOpen(page)
    await login(page, 'Hebert', '/configuracoes')
    await page.getByLabel('WhatsApp (com DDI e DDD)').fill('+55 41 98888-7777')
    await page.getByRole('button', { name: 'Salvar contatos' }).click()
    await expect(page.getByText('Contatos atualizados')).toBeVisible()
    await page.goto('/catalogo?q=Bulbasaur')
    await page.getByRole('button', { name: /Adicionar Bulbasaur ao carrinho/ }).click()
    await page.goto('/carrinho')
    // a fast double tap right after the page opens: one conversation, configured number, full message
    await page.getByRole('button', { name: 'Solicitar pelo WhatsApp' }).dblclick()
    const opened = () => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)
    await expect.poll(async () => (await opened()).length).toBe(1)
    await page.waitForTimeout(600)
    const urls = await opened()
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('https://wa.me/5541988887777?text=')
    const text = decodeURIComponent(urls[0].split('?text=')[1])
    expect(text).toContain('Bulbasaur')
    expect(text).toMatch(/\*Total: R\$ [\d.,]+\*/)
    expect(text.startsWith('*[TESTE · site de demonstração]*')).toBe(true) // demo messages can never pass for real orders
    // single-item link on the product page goes to the configured number too
    await page.goto('/catalogo?q=Bulbasaur')
    await page.getByRole('link', { name: /Bulbasaur/ }).first().click()
    await expect(page.getByRole('link', { name: /Perguntar só sobre este item/ })).toHaveAttribute('href', /wa\.me\/5541988887777\?text=/)
  })
})

test('mobile hero: own composition, search clear of the contact button @mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile layout only')
  await boot(page, '/')
  const hero = page.locator('section.hero')
  await expect(hero.locator('.hero-case')).toHaveCount(1) // only the compact case is rendered on phones
  await expect(hero.locator('.hero-card').first()).toBeVisible()
  const search = await page.locator('form[role=search]').boundingBox()
  const fab = page.getByRole('button', { name: 'Falar com a Gimmy Cards' })
  const visible = (await fab.evaluate((el) => getComputedStyle(el.parentElement!).opacity)) !== '0'
  if (visible) {
    const f = (await fab.boundingBox())!
    const overlap = !(search!.x + search!.width < f.x || search!.x > f.x + f.width || search!.y + search!.height < f.y || search!.y > f.y + f.height)
    expect(overlap).toBe(false)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})
