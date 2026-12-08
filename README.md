# Gimmy Cards — marketplace e gestão

Duas experiências no mesmo app:

- **Marketplace público** (`/`): vitrine de cartas e produtos selados com preços anunciados, sorteios e um carrinho que monta a mensagem para o WhatsApp. Sem login, sem checkout e sem pagamento no site.
- **Área da equipe** (`/painel`): sistema privado para estoque, entrada rápida em feiras, compras, trocas mistas, vendas, despesas, anúncios e lucro. Só administradores autenticados (Hebert, Ana Diebs e Fabricio, com as mesmas permissões); não há cadastro aberto.

**Stack:** React 19 · TypeScript (strict) · Vite 6 · Tailwind CSS 4 · Motion · Supabase (PostgreSQL, Auth, Storage, Realtime) · Vitest · Playwright + axe.

> A V5 (plataforma de leilões) está preservada na tag git local `v5-backup`. A V6/V7 está na branch local `v6-gestao` (cópia de segurança em `../gimmy-cards-v7-backup`). A V8 foi feita na branch local `v8-marketplace`.

---

## 1. Rodar localmente

```bash
npm install
npm run dev
```

Abra **http://localhost:5173** (marketplace) ou **http://localhost:5173/painel** (área da equipe).

Sem variáveis do Supabase, o sistema abre em **modo demonstração**: as migrations SQL reais rodam dentro do navegador (PGlite, num Web Worker) com dados **fictícios**. Na tela de login há perfis de demonstração para **Hebert**, **Ana Diebs** e **Fabricio** (administradores com as mesmas permissões) e uma conta sem acesso. Os perfis de demonstração não têm senha: não há credencial fixa no código. O botão **DEMO** (canto da tela) troca de conta e restaura os dados de exemplo. Nada sai do navegador e o modo demo nunca é usado quando o Supabase está configurado. No modo demo, o marketplace mostra um aviso de que os dados existem só naquele navegador (não são compartilhados entre aparelhos); o botão do WhatsApp abre o número real da Gimmy Cards.

> Windows: se o Smart App Control bloquear binários nativos do Rollup, o `package.json` já força o `@rollup/wasm-node`.

## 2. Módulos

### Marketplace (público)

| Página | O que faz |
|---|---|
| `/` | Busca em destaque, cartas em destaque, disponíveis agora, produtos selados, sorteios e como comprar. |
| `/catalogo`, `/selados` | Catálogo com busca e filtros (cartas: Pokémon, coleção, idioma, condição, preço; selados: categoria, idioma, preço). Filtros em painel lateral no desktop e em folha inferior no celular. |
| `/produto/:id` | Galeria (imagem oficial, frente real e verso real da unidade escolhida no anúncio, com ampliação), identificação, condição, idioma, preço anunciado, disponibilidade (Disponível, Última unidade, Indisponível) e quantidade. Sem foto: placeholder "Sem imagem" com o mascote. |
| `/carrinho` | Carrinho local (fica só no navegador). Confere preço e disponibilidade ao abrir e de novo antes de abrir o WhatsApp `wa.me/5541991321991` com a mensagem pronta. Não reserva, não vende e não cobra. |
| `/sorteios` | Os cinco marcos oficiais com as artes fornecidas; 100 e 250 membros marcados como concluídos. Sem contagem de membros, datas ou ganhadores. |
| Botão flutuante | WhatsApp e Instagram oficiais; fecha com Esc ou clique fora. |

### Área da equipe

| Menu | O que faz |
|---|---|
| Entrada rápida | Código da carta → resultados da TCGdex (português, inglês, japonês) → escolher a versão certa → condição → **como foi adquirida** (Compra, Troca, Troca + dinheiro) → custo ou itens entregues → quantidade. Nunca escolhe sozinho; cadastro manual para promoções ou cartas sem correspondência. A troca usa a mesma função da tela de trocas (`inv_register_trade`). |
| Anúncios | Todos os anúncios: publicados, sem estoque e ocultos. Publicar/retirar sem mexer no estoque. |
| Visão geral | Lucro realizado (com a conta aberta), receita, desembolsos, investimento em estoque (saldo atual), indicadores secundários com comparação ao período anterior e explicações por tooltip. Gráficos: evolução financeira (receita, desembolsos, lucro), gastos por categoria, lucro mensal e movimentação do estoque. Vendas recentes, cartas com maior lucro, últimas despesas, movimentações, alertas e atividade de cada administrador. Filtros: hoje, 7 dias, 30 dias, este mês, este ano, personalizado. |
| Estoque | Cartas e produtos selados (abas Tudo, Cartas, Selados). Busca, filtros (Pokémon, coleção, condição, idioma, situação, categoria, aquisição, anunciado, faixa de custo, data), ordenação e paginação. Detalhe com imagem de catálogo, unidades com fotos físicas (frente e verso), custo interno, anúncio no marketplace e histórico. |
| Produto selado | ETB, Booster Box, Mini Booster Box, Box Colecionável, Blister e Booster avulso (lista provisória, a validar com a equipe). Compra ou estoque existente, custo por unidade. |
| Vendas | Registro com seleção das unidades exatas, preço, despesas da venda e lucro ao vivo; cancelamento com estorno. |
| Aquisições e trocas | Compras (uma ou várias cartas), trocas mistas (cartas, selados e dinheiro em qualquer combinação, com quantidade, valor negociado e direção do dinheiro escolhida pelo usuário), entradas de estoque existente. |
| Despesas | Categorias **Envios**, **Compra de produtos** e **Outros**, com vínculo opcional a uma compra ou troca e cancelamento com estorno. **Compra de cartas** aparece no resumo, mas é registrada em Aquisições (sem despesa duplicada). |
| Relatórios | Estoque, vendas, aquisições, despesas, resultado mensal, movimentações e fluxo de caixa. Exportação CSV pronta para o Excel (BOM UTF-8, `;`, vírgula decimal, dd/mm/aaaa). |
| Histórico | Auditoria de tudo: quem, quando, o quê, com antes/depois das edições. |
| Configurações | Equipe (liberar/remover acesso), minha conta, tema, restaurar demo e as regras de cálculo. |

## 3. Regras financeiras (modelo simplificado)

- **Cada unidade tem custo próprio.** Cadastro em lote com custo comum (por unidade ou total dividido) ou custos/condições individuais.
- **Lucro da venda** = valor da venda − custo exato das unidades vendidas − despesas ligadas à venda. Ex.: comprou por R$ 80, vendeu por R$ 130, pagou R$ 10 de taxa → R$ 40.
- **Venda parcial**: vende só as unidades escolhidas; se os custos ou condições forem diferentes, o sistema exige a escolha das unidades (nunca escolhe sozinho).
- **Desembolsos** = compra de cartas + despesas (envios, produtos, outros) + dinheiro pago em trocas. É o dinheiro que saiu no período.
- **Compra de estoque** é desembolso, **não** despesa: o custo fica como investimento em estoque e só entra no resultado quando a carta é vendida (CMV).
- **Lucro do período** = receita − despesas das vendas − CMV − outras despesas − baixas + ganho em trocas.
- **Trocas**: custo contábil das cartas entregues + dinheiro pago − dinheiro recebido = base de custo das cartas recebidas (nunca negativa), dividida proporcionalmente ao valor atribuído a cada carta (partes iguais se nenhum valor). Valor estimado nunca vira lucro; só o dinheiro recebido acima do custo é ganho realizado.
- **Baixas** (perda/dano) levam o custo da unidade ao resultado, sem caixa.
- **Preço anunciado** (marketplace) é separado do custo e do preço de venda. Não entra no lucro: a venda registra o valor efetivamente negociado.
- **Troca mista**: o valor negociado do que sai fica só como registro; o custo do que entra segue a regra acima, por unidade recebida.
- **Nada confirmado é apagado**: vendas, compras e despesas são canceladas com estorno na mesma data da operação original; edições guardam antes/depois.

## 4. Banco de dados

Migrations novas (as antigas de leilões continuam no histórico e não foram alteradas nem removidas):

| Arquivo | Conteúdo |
|---|---|
| `supabase/migrations/20261122000100_inventory_finance.sql` | Tabelas `inv_cards`, `inv_units`, `inv_acquisitions`, `inv_trades`, `inv_trade_given`, `inv_sales`, `inv_sale_items`, `fin_expenses`, `fin_movements` (caixa), `inv_movements` (estoque); RLS; funções atômicas (`inv_register_acquisition`, `inv_register_sale`, `inv_register_trade`, `fin_record_expense`, cancelamentos, correções), leituras, dashboard, relatórios, importação e equipe. |
| `supabase/migrations/20261123000100_v7_refinements.sql` | V7: categorias simplificadas (dados antigos remapeados, valor original em `legacy_category`), dados do novo dashboard e fechamento da API e das tabelas dos leilões para `anon`/`authenticated` (nada é apagado). |
| `supabase/migrations/20261123000200_v7_storage_lockdown.sql` | Torna privado o bucket antigo de fotos dos leilões e remove o upload de comprovantes. Só no Supabase. |
| `supabase/migrations/20261125000100_v8_catalog_marketplace.sql` | V8: produtos selados e metadados da TCGdex em `inv_cards` (IDs preservados), condição opcional para selados, trocas com quantidade e valor negociado, anúncios (`mkt_listings`) e a API pública (`mkt_catalog`, `mkt_item`, `mkt_check`, `mkt_facets`), que devolve só campos públicos. Nada é apagado. |
| `supabase/migrations/20261126000100_v9_listing_photos_settings.sql` | V9: fotos físicas de UMA unidade escolhida no anúncio (cópias públicas, mostradas só enquanto aquela unidade está disponível), contatos da loja editáveis (`mkt_settings`, `mkt_contact`, `mkt_update_contact`) e imagens estáticas `/produtos/*.webp` aceitas como imagem de catálogo. |
| `supabase/migrations/20261125000200_v8_catalog_storage.sql` | Bucket **público** `catalog-public` para imagens de catálogo e para as cópias das fotos da unidade escolhida no anúncio (as originais continuam no bucket privado). Só no Supabase. |
| `supabase/migrations/20261122000200_inventory_storage.sql` | Bucket **privado** `inventory-images` (fotos lidas por URL assinada, só equipe) e Realtime das tabelas de estoque. Só no Supabase. |

Garantias no servidor: todas as escritas passam por funções `SECURITY DEFINER` que exigem administrador (`require_team()`), travam as unidades (`FOR UPDATE`, em ordem estável), recusam unidade indisponível (`UNIT_UNAVAILABLE`), impedem a mesma unidade em duas vendas ativas (índice único parcial) e aceitam `client_key` para não duplicar operações em cliques repetidos. Tabelas novas: leitura só para administradores via RLS, sem `insert/update/delete` direto para `anon`/`authenticated`.

## 5. Supabase (produção)

1. Crie o projeto (região São Paulo recomendada) e aplique **todas** as migrations em ordem (`supabase db push` ou SQL Editor).
2. **Authentication → Providers → Email**: desative *Allow new users to sign up* (não há cadastro público).
3. Crie as contas pelo painel: **Authentication → Users → Invite user** (Hebert e os demais).
4. Libere o primeiro administrador no **SQL Editor**:

   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'EMAIL-DO-HEBERT@exemplo.com');
   ```

   Os demais podem ser liberados pelo próprio sistema em **Configurações → Equipe** (todos os administradores têm as mesmas permissões).
5. *URL Configuration*: *Site URL* = seu domínio; adicione `https://SEU-DOMINIO/nova-senha` e `https://SEU-DOMINIO/entrar` em *Redirect URLs*.
6. Copie `.env.example` para `.env.local`:

   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```

   A chave `service_role` **nunca** vai no frontend.

## 6. Testes

```bash
npm test            # Vitest: domínio, CSV, períodos, componentes + banco (PGlite)
npm run test:db     # só os testes de banco (migrations reais)
npx playwright install chromium   # uma vez
npm run test:e2e    # Playwright no modo demo + axe nos dois temas
TCGDEX_LIVE=1 npx vitest run src/lib/tcgdex.live.test.ts   # chamadas reais à API TCGdex (opcional)
npm run lint
npm run typecheck
npm run build
```

## 7. Estrutura

```
supabase/migrations/     histórico V1–V5 + V6 (estoque e finanças)
src/app/                 providers, AppLayout (sidebar recolhível + navegação mobile)
src/lib/                 api (RPC tipada), backend (Supabase | demo), inventory (períodos, CSV, cálculos), labels
src/lib/demo/            modo demonstração (PGlite + dados fictícios via funções reais)
src/components/          ui, cards (fotos, recorte), charts, forms (cadastro/unidades/despesas), layout
src/pages/               Dashboard, stock, sales, acquisitions, Expenses, Reports, History, Settings, auth
tests/db  tests/e2e      testes SQL (PGlite) e Playwright
```

## 8. Segurança e privacidade

Veja [docs/SEGURANCA-E-PRIVACIDADE.md](docs/SEGURANCA-E-PRIVACIDADE.md): revisão técnica, riscos que dependem da infraestrutura e itens que exigem análise jurídica. A política de privacidade fica em `/privacidade`, acessível antes do login, com os campos pendentes marcados.

## 9. TCGdex

- API pública e gratuita, sem chave (https://tcgdex.dev). Os dados do projeto são MIT. As imagens das cartas pertencem à The Pokémon Company/Nintendo; a TCGdex não publica termos sobre uso comercial das imagens. Antes de publicar o marketplace, a Gimmy Cards deve validar esse uso (ou enviar fotos próprias como imagem de catálogo).
- `pt-br` na TCGdex tem só cartas do TCG Pocket; as cartas físicas em português estão em `pt`. Sets do Pocket são filtrados.
- O número sozinho repete em várias coleções: o sistema mostra a lista e pede a escolha. Com o total da coleção (`025/165`) a busca fica precisa.
- Cada carta cadastrada guarda um snapshot (id, idioma, coleção, número, imagem, data), então registros antigos não dependem da API.

## 10. Pendências de produção

- Projeto Supabase (URL + anon key), aplicação das migrations e criação das contas.
- Desativar o cadastro público no Supabase Auth e configurar SMTP próprio (convites e recuperação de senha).
- Cancelamento de trocas (hoje: correção por baixa/ajuste; compras, vendas e despesas já têm cancelamento com estorno).
- Validar com a Gimmy Cards o uso público das imagens da TCGdex no marketplace e a lista provisória de categorias de selados.
- Hospedagem com rewrite de SPA (todas as rotas para `index.html`) e cabeçalhos de segurança; o marketplace e o painel ficam no mesmo domínio.
- Estoque e anúncios só são compartilhados entre aparelhos com o Supabase configurado; o modo demo é local.
- Produtos selados abertos ou fracionados não são tratados nesta versão; "Modo Feira" para tablets de visitantes não foi implementado (o marketplace já funciona em tablets).
- Imagens reais de produtos selados: as cinco enviadas pela Gimmy Cards estão em `public/produtos/` (WebP 900 px e 420 px). A Box Coleção Especial Pikachu ainda não tem foto e mostra o placeholder.
- Fotos físicas das unidades: o modo demo não tem fotos reais; elas são enviadas pela equipe no detalhe de cada unidade e escolhidas no anúncio.
