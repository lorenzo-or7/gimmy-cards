import { expect, test, type Page } from '@playwright/test'

/**
 * V9.2: trades in four steps (TCGdex inside the trade, reuse of a registered
 * card WITHOUT touching its stock, explicit cash direction, review) and
 * "register + list" in the quick entry, the full card form, sealed products
 * and trades. TCGdex is mocked for determinism.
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
const mockTcgdex = (page: Page) =>
  page.route('https://api.tcgdex.net/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) })
    if (path === '/v2/pt/sets') return json([{ id: 'sv03.5', name: '151', cardCount: { official: 165, total: 207 } }])
    if (path === '/v2/pt/series/tcgp') return json({ sets: [] })
    if (path === '/v2/pt/cards/sv03.5-150')
      return json({ id: 'sv03.5-150', localId: '150', name: 'Mewtwo', image: 'https://assets.tcgdex.net/pt/sv/sv03.5/150', category: 'Pokémon', set: { id: 'sv03.5', name: '151', cardCount: { official: 165 } } })
    if (path === '/v2/pt/cards/sv03.5-145')
      return json({ id: 'sv03.5-145', localId: '145', name: 'Zapdos', image: '', category: 'Pokémon', set: { id: 'sv03.5', name: '151', cardCount: { official: 165 } } })
    return json([])
  })
const next = (page: Page) => page.getByRole('button', { name: /^Continuar/ }).first().click()
const stockCount = async (page: Page, q: string) => {
  await page.goto(`/estoque?q=${encodeURIComponent(q)}`)
  await page.getByRole('link', { name: new RegExp(q) }).first().click()
  const t = await page.getByText(/^\d+ unidades?$/).first().textContent()
  return Number(t!.match(/\d+/)![0])
}
const tradeLinks = async (page: Page) => {
  await page.goto('/aquisicoes')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // the seed always has trades: wait for the list before counting
  await expect(page.getByRole('link', { name: /T-\d{4}/ }).first()).toBeVisible()
  return page.getByRole('link', { name: /T-\d{4}/ }).count()
}

test.describe('V9.2 trades', () => {
  test('card for card reusing a registered card: one unit leaves, a NEW unit enters, existing units stay, listed at once', async ({ page }) => {
    await login(page, 'Hebert', '/estoque')
    const before = await stockCount(page, 'Bulbasaur')
    await page.goto('/aquisicoes/troca')
    // step 1: what Gimmy hands over (reserved units cannot be picked)
    await next(page)
    await expect(page.getByRole('alert')).toHaveText('Marque ao menos um item que a Gimmy entrega.')
    await page.getByLabel('Buscar no estoque').fill('Sylveon')
    await page.locator('label').filter({ hasText: 'Sylveon V' }).first().click()
    await expect(page.getByText(/Sylveon V · NM · custo R\$\s207,05/)).toBeVisible()
    await next(page)
    // step 2: reuse the data of a registered card
    await page.getByRole('tab', { name: 'Usar dados de uma carta já cadastrada' }).click()
    await expect(page.getByText(/Uma unidade nova é criada; as que já estão no estoque continuam lá/)).toBeVisible()
    await page.getByLabel('Buscar carta cadastrada').fill('Bulbasaur')
    await page.locator('section[aria-label="Adicionar item recebido"] li button').filter({ hasText: 'Bulbasaur' }).first().click()
    const item = page.locator('ul[aria-label="Itens recebidos"] > li').first()
    await expect(item.getByText('Entra como unidade nova')).toBeVisible()
    await item.getByLabel('Condição').selectOption('SP')
    await next(page)
    await expect(page.getByRole('alert')).toContainText('Informe o preço de anúncio de Bulbasaur')
    await item.getByLabel('Preço público (cada)').fill('19,90')
    await next(page)
    // step 3: no cash
    await expect(page.getByRole('radio', { name: /Sem diferença em dinheiro/ })).toHaveAttribute('aria-checked', 'true')
    await next(page)
    // step 4: review
    const review = page.getByRole('region', { name: /Revisar e confirmar/ })
    await expect(review.getByText('1 item sai do estoque')).toBeVisible()
    await expect(review.getByText('1 unidade nova no estoque')).toBeVisible()
    await expect(review.getByText(/anúncio por R\$\s19,90 cada/)).toBeVisible()
    await expect(review.getByText('R$ 207,05').first()).toBeVisible()
    await page.getByRole('button', { name: 'Confirmar troca' }).click()
    await expect(page.getByRole('heading', { name: 'Troca registrada' })).toBeVisible()
    await expect(page.getByText(/Um item recebido já está anunciado no marketplace/)).toBeVisible()

    expect(await stockCount(page, 'Bulbasaur')).toBe(before + 1)
    await page.goto('/catalogo?q=Bulbasaur&condicao=SP')
    await page.getByRole('link', { name: /Bulbasaur/ }).first().click()
    await expect(page.getByText('R$ 19,90').first()).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/207,05|custo/i)
  })

  test('sealed for two cards (TCGdex + manual) with cash paid; double confirm saves once; the listed card is public', async ({ page }) => {
    await mockTcgdex(page)
    await login(page, 'Fabricio', '/aquisicoes')
    const trades = await tradeLinks(page)
    await page.goto('/aquisicoes/troca')
    await page.getByLabel('Buscar no estoque').fill('Blister')
    await page.locator('label').filter({ hasText: 'Blister Triplo 151' }).locator('input:not([disabled])').first().check()
    await next(page)
    // received 1: TCGdex search inside the trade
    await page.getByLabel('Código ou nome da carta recebida').fill('sv03.5-150')
    await page.locator('section[aria-label="Resultados da TCGdex"] li button').first().click()
    const items = page.locator('ul[aria-label="Itens recebidos"] > li')
    await expect(items.first().getByText('Mewtwo')).toBeVisible()
    await items.first().getByLabel('Valor negociado (cada)').fill('30')
    await items.first().getByLabel('Preço público (cada)').fill('99,90')
    // received 2: manual card, stock only
    await page.getByRole('button', { name: 'Adicionar outro item recebido' }).click()
    await page.getByRole('tab', { name: 'Carta sem TCGdex' }).click()
    await page.getByRole('button', { name: 'Adicionar carta manual' }).click()
    await items.nth(1).getByLabel('Nome da carta').fill('Pikachu Promo Feira')
    await items.nth(1).getByLabel('Valor negociado (cada)').fill('10')
    await items.nth(1).getByLabel('Anunciar também no marketplace').uncheck()
    await next(page)
    // step 3: the direction is explicit and the amount is required
    await page.getByRole('radio', { name: /A Gimmy paga/ }).click()
    await next(page)
    await expect(page.getByRole('alert')).toContainText('Informe quanto a Gimmy paga')
    await page.getByLabel('Quanto a Gimmy paga').fill('20')
    await expect(page.getByText(/A Gimmy entrega 1 item, recebe 2 unidades e paga R\$\s20,00/)).toBeVisible()
    await next(page)
    const review = page.getByRole('region', { name: /Revisar e confirmar/ })
    await expect(review.getByText('Dinheiro que a Gimmy paga')).toBeVisible()
    await expect(review.getByText('R$ 65,00').first()).toBeVisible() // 45 (blister) + 20 paid
    await expect(review.getByText('R$ 48,75').first()).toBeVisible() // 65 × 30/40
    await expect(review.getByText('R$ 16,25').first()).toBeVisible() // 65 × 10/40
    await expect(review.getByText('só estoque, sem anúncio')).toBeVisible()
    await page.getByRole('button', { name: 'Confirmar troca' }).dblclick()
    await expect(page.getByRole('heading', { name: 'Troca registrada' })).toBeVisible()
    expect(await tradeLinks(page)).toBe(trades + 1)

    await page.goto('/catalogo?q=Mewtwo')
    await page.getByRole('link', { name: /Mewtwo/ }).first().click()
    await expect(page.getByText('R$ 99,90').first()).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/48,75|custo/i)
    await page.goto('/catalogo?q=Pikachu%20Promo%20Feira')
    await expect(page.getByRole('link', { name: /Pikachu Promo Feira/ })).toHaveCount(0)
  })

  test('going back keeps everything filled in @mobile', async ({ page }) => {
    await login(page, 'Ana Diebs', '/aquisicoes/troca')
    await page.getByLabel('Buscar no estoque').fill('Ninetales')
    await page.locator('label').filter({ hasText: 'Ninetales' }).first().click()
    await next(page)
    await page.getByRole('tab', { name: 'Produto selado' }).click()
    await page.getByRole('button', { name: 'Produto selado ainda não cadastrado' }).click()
    await page.getByLabel('Nome do produto').fill('Mini Tin Gimmy')
    await page.getByLabel('Preço público (cada)').fill('59')
    await noOverflow(page)
    await page.getByRole('button', { name: /Voltar/ }).first().click()
    await expect(page.getByText(/Ninetales · NM · custo/).first()).toBeVisible()
    await next(page)
    await expect(page.getByLabel('Nome do produto')).toHaveValue('Mini Tin Gimmy')
    await expect(page.getByLabel('Preço público (cada)')).toHaveValue('59')
    await noOverflow(page)
  })
})

test.describe('V9.2 register and list', () => {
  test('quick entry with immediate listing: the card is in stock and public at the chosen price, never the cost', async ({ page }) => {
    await mockTcgdex(page)
    await login(page, 'Fabricio', '/entrada-rapida')
    await page.getByLabel('Código da carta').fill('sv03.5-145')
    await page.locator('section[aria-label="Resultados da TCGdex"] li button').first().click()
    await page.getByLabel(/Custo de aquisição/).fill('12')
    await page.getByRole('button', { name: 'Aumentar quantidade' }).click()
    await expect(page.getByLabel('Anunciar também no marketplace')).toBeChecked()
    await expect(page.getByLabel('Preço público (cada)')).toHaveValue('') // never pre-filled with the cost
    await page.getByRole('button', { name: 'Cadastrar e anunciar' }).click()
    await expect(page.getByRole('alert')).toContainText('Informe o preço de anúncio')
    await page.getByLabel('Preço público (cada)').fill('34,90')
    await page.getByRole('button', { name: 'Cadastrar e anunciar' }).click()
    await expect(page.getByText(/Zapdos: 2 unidades cadastradas \(R\$\s24,00\) e anunciada no marketplace/)).toBeVisible()
    await page.goto('/catalogo?q=Zapdos')
    await page.getByRole('link', { name: /Zapdos/ }).first().click()
    await expect(page.getByText('R$ 34,90').first()).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/R\$\s?12,00|custo/i)
  })

  test('full card form with listing; a sale lowers the public availability', async ({ page }) => {
    await login(page, 'Hebert', '/estoque/nova')
    await page.getByLabel('Nome da carta').fill('Articuno Gimmy')
    await page.getByLabel('Quantidade').fill('2')
    await page.getByLabel('Custo de aquisição').fill('8')
    await page.getByLabel('Preço público (cada)').fill('25')
    await page.getByRole('button', { name: 'Salvar e anunciar' }).click()
    await expect(page.getByRole('heading', { name: 'Carta no estoque' })).toBeVisible()
    await expect(page.getByText(/Anúncio publicado no marketplace/)).toBeVisible()
    await page.goto('/catalogo?q=Articuno')
    await page.getByRole('link', { name: /Articuno Gimmy/ }).first().click()
    await expect(page.getByText('R$ 25,00').first()).toBeVisible()
    await expect(page.getByText('Última unidade')).toHaveCount(0)
    // sell one unit
    await page.goto('/vendas/nova')
    await page.getByLabel('Buscar carta em estoque').fill('Articuno')
    await page.getByRole('button', { name: /Articuno Gimmy .*em estoque/ }).click()
    await page.getByLabel('Preço de venda de Articuno Gimmy').fill('25')
    await page.getByRole('button', { name: 'Revisar e confirmar' }).click()
    await page.getByRole('dialog', { name: 'Confirmar venda?' }).getByRole('button', { name: 'Confirmar venda' }).click()
    await expect(page.getByRole('heading', { name: 'Venda registrada' })).toBeVisible()
    await page.goto('/catalogo?q=Articuno')
    await page.getByRole('link', { name: /Articuno Gimmy/ }).first().click()
    await expect(page.getByText('Última unidade').first()).toBeVisible()
  })

  test('sealed product registered and listed in one step', async ({ page }) => {
    await login(page, 'Ana Diebs', '/estoque/selado/novo')
    await page.getByLabel('Nome do produto').fill('ETB Gimmy Teste')
    await page.getByLabel('Quantidade').fill('3')
    await page.getByLabel('Custo por unidade').fill('200')
    await page.getByLabel('Preço público (cada)').fill('349,90')
    await expect(page.getByText(/3 unidades entram à venda/)).toBeVisible()
    await page.getByRole('button', { name: 'Registrar e anunciar' }).click()
    await expect(page.getByRole('heading', { name: 'Produto registrado' })).toBeVisible()
    await page.goto('/selados?q=Gimmy%20Teste')
    await page.getByRole('link', { name: /ETB Gimmy Teste/ }).first().click()
    await expect(page.getByText('R$ 349,90').first()).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/200,00|custo/i)
    await page.goto('/anuncios')
    await expect(page.locator('li').filter({ hasText: 'ETB Gimmy Teste' }).first()).toBeVisible()
  })
})
