import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/**
 * V7/V8 — the admin walkthrough, end to end in DEMO mode (real SQL in PGlite):
 * login, dashboard, stock, card registration, purchase, trade, sale, profit,
 * history, reports, plus permissions, persistence, themes and mobile.
 */
const boot = async (page: Page, path = '/') => {
  await page.goto(path)
  // wait for React to mount (the splash itself is rendered by React), then for the boot to finish
  await page.waitForFunction(() => (document.getElementById('root')?.childElementCount ?? 0) > 0)
  await expect(page.getByRole('status', { name: 'Carregando Gimmy Cards' })).toHaveCount(0, { timeout: 90_000 })
}
const login = async (page: Page, who = 'Hebert', path = '/painel') => {
  await boot(page, `/entrar${path !== '/painel' ? `?voltar=${encodeURIComponent(path)}` : ''}`)
  await page.getByRole('button', { name: new RegExp(`^${who}`) }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/entrar'))
}
const profitValue = (page: Page) => page.getByRole('region', { name: 'Lucro realizado' }).locator('p.tabular').first()
const brl = (s: string) => Number(s.replace(/[^\d,-]/g, '').replace(',', '.'))
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

test.describe('access', () => {
  test('private system: visitors are sent to login, non-team accounts are blocked', async ({ page }) => {
    await boot(page, '/estoque')
    await expect(page).toHaveURL(/\/entrar\?voltar=%2Festoque/)
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
    await expect(page.getByText(/cadastre-se/i)).toHaveCount(0) // no public sign-up
    await page.getByRole('button', { name: /^Conta sem acesso/ }).click()
    await expect(page.getByRole('heading', { name: 'Acesso não liberado' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0)
  })

  test('demo profiles are the three official admins, without passwords; the session survives reloads', async ({ page }) => {
    await boot(page, '/entrar')
    await expect(page.getByLabel('Senha')).toHaveCount(0) // no typed credentials in demo mode
    for (const n of ['Hebert', 'Ana Diebs', 'Fabricio']) await expect(page.getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Política de privacidade' })).toBeVisible()
    await page.getByRole('button', { name: /^Ana Diebs/ }).click()
    await expect(page.getByText(/^(Bom dia|Boa tarde|Boa noite), Ana$/)).toBeVisible()
    for (const path of ['/estoque', '/vendas', '/painel']) {
      await boot(page, path)
      await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Sair da conta' }).click()
    await expect(page).toHaveURL(/\/entrar/)
    await boot(page, '/painel')
    await expect(page).toHaveURL(/\/entrar/)
  })

  test('privacy policy is readable before login, the system is not', async ({ page }) => {
    await boot(page, '/privacidade')
    await expect(page.getByRole('heading', { name: 'Política de privacidade' })).toBeVisible()
    await expect(page.getByText('[A PREENCHER: CNPJ, se houver]')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0)
  })
})

test.describe('dashboard', () => {
  test('overview shows the four charts, explains the numbers and follows the period filter', async ({ page }) => {
    await login(page)
    await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible()
    for (const t of ['Evolução financeira', 'Gastos por categoria', 'Lucro mensal', 'Movimentação do estoque', 'Itens com maior lucro', 'Últimas despesas', 'Equipe no período'])
      await expect(page.getByRole('heading', { name: t })).toBeVisible()
    await expect(page.getByRole('button', { name: /Total de dinheiro gasto no período/ })).toBeVisible() // explanation of "Desembolsos"
    await expect(page.getByText(/gastos com envios/)).toBeVisible()
    const month30 = await profitValue(page).textContent()
    await page.getByRole('radio', { name: 'Hoje' }).click()
    await expect(page).toHaveURL(/periodo=today/)
    await expect(profitValue(page)).not.toHaveText(month30!)
    await page.getByRole('radio', { name: 'Este ano' }).click()
    await expect(page).toHaveURL(/periodo=year/)
    await page.getByRole('radio', { name: 'Personalizado' }).click()
    await expect(page.getByLabel('Data inicial')).toBeVisible()
    await page.getByRole('button', { name: 'Ver tabela' }).first().click()
    await expect(page.getByRole('table').first()).toBeVisible()
  })
})

test.describe('stock and operations', () => {
  test('register a card with units of different costs (individual stock)', async ({ page }) => {
    await login(page, 'Fabricio', '/estoque/nova')
    await page.getByLabel('Nome da carta').fill('Lapras ex')
    await page.getByLabel('Coleção').fill('151')
    await page.getByRole('radio', { name: 'Custos ou condições diferentes' }).click()
    await page.getByRole('button', { name: 'Adicionar unidade' }).click()
    await page.getByRole('button', { name: 'Adicionar unidade' }).click()
    await page.getByLabel('Custo da unidade 1').fill('10')
    await page.getByLabel('Custo da unidade 2').fill('12,50')
    await page.getByLabel('Custo da unidade 3').fill('15')
    await page.getByLabel('Condição da unidade 3').selectOption('SP')
    await expect(page.getByText(/3 unidades · custo total R\$\s37,50/)).toBeVisible()
    await page.getByLabel('Anunciar também no marketplace').uncheck() // stock only (listing covered in v92.spec)
    await page.getByRole('button', { name: 'Salvar no estoque' }).click()
    await expect(page.getByRole('heading', { name: 'Carta no estoque' })).toBeVisible()
    await page.getByRole('link', { name: 'Ver carta' }).click()
    await expect(page.getByRole('heading', { name: 'Lapras ex' })).toBeVisible()
    await expect(page.getByText('3 unidades', { exact: true })).toBeVisible()
    for (const v of ['R$ 10,00', 'R$ 12,50', 'R$ 15,00']) await expect(page.getByText(v, { exact: true }).first()).toBeVisible()
    await expect(page.locator('#conteudo').getByText('Carta cadastrada')).toBeVisible() // card history
  })

  test('batch purchase splits a lot total, and the stock list finds it', async ({ page }) => {
    await login(page, 'Ana Diebs', '/aquisicoes/compra')
    await page.getByLabel('Nome da carta').fill('Pichu')
    await page.getByLabel('Quantidade').fill('5')
    await page.getByLabel('Valor pago').fill('50')
    await page.getByLabel('O valor é').selectOption('total')
    await page.getByRole('button', { name: 'Adicionar despesa' }).click()
    await page.getByLabel('Valor da despesa 1').fill('8')
    await expect(page.getByText(/5 unidades · custo total R\$\s50,00/)).toBeVisible()
    await expect(page.locator('aside').getByText('R$ 58,00')).toBeVisible() // cash out = cards + shipping
    await page.getByRole('button', { name: 'Registrar compra' }).click()
    await expect(page.getByRole('heading', { name: 'Compra registrada' })).toBeVisible()
    await page.goto('/estoque?q=pichu')
    await expect(page.getByRole('link', { name: /Pichu/ }).first()).toBeVisible()
    await page.getByRole('link', { name: /Pichu/ }).first().click()
    await expect(page.getByText('5 unidades', { exact: true })).toBeVisible()
  })

  test('trade: cards given leave, cards received enter with the reviewed cost basis', async ({ page }) => {
    await login(page, 'Hebert', '/aquisicoes/troca')
    await page.getByLabel('Buscar no estoque').fill('Sylveon')
    await page.locator('label').filter({ hasText: 'Sylveon V' }).first().click()
    await page.getByRole('button', { name: /Continuar/ }).first().click()
    await page.getByRole('tab', { name: 'Carta sem TCGdex' }).click()
    await page.getByRole('button', { name: 'Adicionar carta manual' }).click()
    await page.getByLabel('Nome da carta').fill('Mewtwo V')
    await page.getByLabel('Valor negociado (cada)').fill('300')
    await page.getByLabel('Anunciar também no marketplace').uncheck()
    await page.getByRole('button', { name: /Continuar/ }).first().click()
    await page.getByRole('radio', { name: /A Gimmy paga/ }).click()
    await page.getByLabel('Quanto a Gimmy paga').fill('40')
    await page.getByRole('button', { name: /Continuar/ }).first().click()
    const review = page.getByRole('region', { name: /Revisar e confirmar/ })
    await expect(review.getByText('R$ 207,05').first()).toBeVisible() // book cost of Sylveon V
    await expect(review.getByText('R$ 247,05').first()).toBeVisible() // basis = 207,05 + 40
    await page.getByRole('button', { name: 'Confirmar troca' }).click()
    await expect(page.getByRole('heading', { name: 'Troca registrada' })).toBeVisible()
    await page.getByRole('link', { name: 'Ver troca' }).click()
    await expect(page.getByText('Cartas entregues').first()).toBeVisible()
    await expect(page.getByText('Entregue em troca')).toBeVisible()
    await expect(page.getByText('Mewtwo V')).toBeVisible()
  })

  test('partial sale with different costs: the user picks the units, profit and dashboard update', async ({ page }) => {
    await login(page, 'Hebert', '/painel?periodo=today')
    const before = brl((await profitValue(page).textContent())!)
    await page.goto('/vendas/nova')
    await page.getByLabel('Buscar carta em estoque').fill('Pikachu')
    await page.getByRole('button', { name: /^Pikachu 151/ }).click()
    // costs differ (6,00 and 5,50): the system asks which units leave instead of choosing
    await expect(page.getByText('Custos ou condições diferentes: escolha quais unidades saem')).toBeVisible()
    const six = page.locator('label').filter({ hasText: 'custo R$ 6,00' })
    await six.nth(0).click()
    await six.nth(1).click()
    await page.getByLabel('Preço de venda de Pikachu').fill('20')
    await page.getByRole('button', { name: 'Adicionar despesa' }).click()
    await page.getByLabel('Valor da despesa 1').fill('3')
    const summary = page.locator('aside')
    await expect(summary.getByText('R$ 40,00')).toBeVisible()
    await expect(summary.getByText('R$ 12,00')).toBeVisible()
    await expect(summary.getByText('R$ 25,00')).toBeVisible() // 40 − 12 − 3
    await page.getByRole('button', { name: 'Revisar e confirmar' }).click()
    await page.getByRole('dialog', { name: 'Confirmar venda?' }).getByRole('button', { name: 'Confirmar venda' }).click()
    await expect(page.getByRole('heading', { name: 'Venda registrada' })).toBeVisible()
    await expect(page.locator('img[data-mascot="celebrating"]')).toBeVisible()
    await page.getByRole('link', { name: 'Ver lucro atualizado' }).click()
    await page.getByRole('radio', { name: 'Hoje' }).click()
    await expect.poll(async () => brl((await profitValue(page).textContent())!)).toBeCloseTo(before + 25, 2)

    // persisted after a full reload; 6 Pikachu units remain (2 sold of 8)
    await boot(page, '/vendas')
    await expect(page.getByRole('link', { name: /Pikachu/ }).first()).toBeVisible()
  })

  test('a sale can be cancelled with reversal, units return to stock, history keeps both', async ({ page }) => {
    await login(page, 'Fabricio', '/vendas')
    await page.getByRole('link', { name: /Greninja/ }).first().click()
    await page.getByRole('button', { name: 'Cancelar venda' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox').fill('Lançada em duplicidade')
    await dialog.getByRole('button', { name: 'Cancelar venda' }).click()
    await expect(page.getByText(/Cancelada por Fabricio/)).toBeVisible()
    await page.goto('/historico')
    await expect(page.getByText('Venda cancelada').first()).toBeVisible()
    await expect(page.getByText('Motivo: Lançada em duplicidade')).toBeVisible()
  })

  test('shipping expense: simplified categories, card purchases go to acquisitions, dashboard updates', async ({ page }) => {
    await login(page, 'Ana Diebs', '/painel?periodo=today')
    const spend = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Gastos por categoria' }) })
    const before = brl((await spend.locator('p.tabular').first().textContent())!)
    await page.goto('/despesas')
    await page.getByRole('button', { name: 'Lançar despesa' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Lançar despesa' })
    for (const c of ['Envios', 'Compra de produtos', 'Outros', 'Compra de estoque']) await expect(dialog.getByRole('radio', { name: new RegExp(c) })).toBeVisible()
    await expect(dialog.getByText(/Taxas de venda/)).toHaveCount(0)
    await dialog.getByRole('radio', { name: /Compra de estoque/ }).click()
    await expect(dialog.getByRole('link', { name: 'Registrar compra de cartas' })).toBeVisible()
    await dialog.getByRole('radio', { name: /Envios/ }).click()
    await dialog.getByLabel('Valor').fill('-5')
    await expect(dialog.getByLabel('Valor')).toHaveValue('5') // the minus sign is not accepted
    await dialog.getByLabel('Valor').fill('19,90')
    await dialog.getByLabel('Descrição').fill('Correios, pedido do grupo')
    await dialog.getByRole('button', { name: 'Lançar despesa' }).click()
    await expect(page.getByText('Correios, pedido do grupo')).toBeVisible()
    await page.goto('/painel?periodo=today')
    await expect.poll(async () => brl((await spend.locator('p.tabular').first().textContent())!)).toBeCloseTo(before + 19.9, 2)
  })

  test('a sale cannot take more units than are in stock, nor go without a price', async ({ page }) => {
    await login(page, 'Fabricio', '/vendas/nova')
    await page.getByLabel('Buscar carta em estoque').fill('Vulpix')
    await page.getByRole('button', { name: /^Vulpix/ }).click()
    await expect(page.getByRole('button', { name: 'Aumentar quantidade' })).toBeDisabled() // only 1 left
    await page.getByRole('button', { name: 'Revisar e confirmar' }).click()
    await expect(page.locator('aside').getByRole('alert')).toContainText('Informe o preço')
  })
})

test.describe('reports and history', () => {
  test('reports export an Excel-ready CSV; spreadsheet import is gone', async ({ page }) => {
    await login(page, 'Hebert', '/relatorios?relatorio=sales&periodo=30d')
    await expect(page.getByRole('button', { name: /Importar/ })).toHaveCount(0)
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar para Excel (CSV)' }).click()])
    const csv = readFileSync((await dl.path())!, 'utf8')
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1).split('\r\n')[0]).toBe('Data;Venda;Unidade;Carta;Coleção;Condição;Preço;Custo;Despesas (rateio);Lucro;Responsável')
    expect(csv).toMatch(/\d{2}\/\d{2}\/\d{4};V-\d{4}/)
    await page.getByRole('tab', { name: 'Despesas' }).click()
    await expect(page.getByRole('cell', { name: /^(Envios|Compra de produtos|Outros)$/ }).first()).toBeVisible()
    await page.goto('/estoque')
    await expect(page.getByRole('link', { name: /Importar/ })).toHaveCount(0)
  })

  test('history lists who did what, with before/after for edits', async ({ page }) => {
    await login(page, 'Hebert', '/historico')
    await expect(page.getByText('Venda registrada').first()).toBeVisible()
    await page.getByLabel('Administrador').selectOption({ label: 'Fabricio' })
    await expect(page.locator('ol li').first()).toContainText('Fabricio')
    await page.getByLabel('Administrador').selectOption({ label: 'Todos' })
    await page.getByLabel('Tipo').selectOption('unit')
    await expect(page.getByText('Situação alterada').first()).toBeVisible()
  })
})

test.describe('quality', () => {
  test('both themes pass axe (no serious or critical issues) on the dashboard and stock', async ({ page }) => {
    await login(page)
    const first = (await page.locator('html').getAttribute('data-theme')) as string
    for (const theme of [first, first === 'dark' ? 'light' : 'dark']) {
      if (theme !== first) await page.getByRole('switch', { name: /Mudar para tema/ }).first().click()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      for (const path of ['/painel', '/estoque', '/vendas/nova', '/entrada-rapida', '/', '/catalogo', '/selados']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.waitForTimeout(400)
        const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
        const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
        expect(bad.map((v) => `${theme} ${path}: ${v.id} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([])
      }
    }
  })

  test('mobile: dedicated navigation, register sheet, no horizontal overflow @mobile', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile layout only')
    await login(page)
    const bottom = page.getByRole('navigation', { name: 'Navegação inferior' })
    await expect(bottom).toBeVisible()
    await noOverflow(page)
    await bottom.getByRole('button', { name: 'Registrar operação' }).click()
    await page.getByRole('dialog', { name: 'Registrar operação' }).getByRole('link', { name: /Registrar venda/ }).click()
    await expect(page.getByRole('heading', { name: 'Registrar venda' })).toBeVisible()
    await noOverflow(page)
    for (const path of ['/estoque', '/relatorios', '/aquisicoes/troca', '/despesas']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await noOverflow(page)
    }
    await bottom.getByRole('button', { name: 'Mais' }).click()
    await expect(page.getByRole('dialog', { name: 'Mais opções' }).getByRole('link', { name: 'Histórico' })).toBeVisible()
  })
})
