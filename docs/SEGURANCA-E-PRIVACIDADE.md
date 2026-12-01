# Segurança e privacidade — revisão V9 (26/11/2026)

Revisão técnica feita no código local. Não substitui teste de invasão nem análise jurídica, e um build aprovado não significa que o sistema está seguro.

## 0. V8: marketplace público e área privada

| Ponto | Como foi tratado | Verificado por |
|---|---|---|
| Separação público/privado | Visitantes (papel `anon`) só executam `mkt_catalog`, `mkt_item`, `mkt_check` e `mkt_facets`. Elas devolvem só campos públicos: nome, coleção, número, idioma, condição, categoria, preço anunciado, descrição pública, imagem de catálogo, rótulo de disponibilidade e quantidade máxima (limitada a 10). Nenhuma tabela é legível por `anon`. | Teste de banco com `set role anon`: leitura de `mkt_listings`, `inv_cards`, `inv_units`, `fin_movements` e `inv_sales` recusada; funções administrativas recusadas; resposta do catálogo sem custo, lucro, notas ou ids de unidade. |
| Escrita pública | Não existe função pública de escrita. Anúncios só por `mkt_save_listing` e `mkt_set_published` (exigem `require_team()`), com auditoria. | Testes de banco (`FORBIDDEN`, `AUTH_REQUIRED`, `permission denied` em insert). |
| Disponibilidade | Calculada no banco a partir das unidades `available`; reservadas e vendidas nunca aparecem. Publicar exige unidade disponível e preço maior que zero. | Testes de banco e E2E. |
| Imagens | Imagem de catálogo: TCGdex (só URLs de `assets.tcgdex.net`, validadas no banco) ou o bucket público `catalog-public`. Fotos das unidades continuam no bucket privado; só a cópia escolhida no anúncio fica pública (ver V9). | Restrição `check` no banco e teste `INVALID_IMAGE`. |
| Carrinho | Só no `localStorage` do visitante; conferido no servidor ao abrir e antes do WhatsApp. Não reserva nem registra venda. | Testes unitários e E2E. |
| WhatsApp | Link `wa.me` com a mensagem codificada (`encodeURIComponent`); a janela aberta tem `opener` anulado. | Teste unitário e E2E. |
| CSP | Só foram acrescentados `https://api.tcgdex.net` (connect-src) e `https://assets.tcgdex.net` (img-src). | Build. |
| Rotas | `/` é o marketplace; tudo da equipe continua atrás do login, e contas sem papel de administrador veem "Acesso não liberado". | E2E. |
| Busca na TCGdex | Feita no navegador do administrador, sem dados pessoais (só o código ou o nome digitado). Tempo limite de 8 s, cancelamento e cache por sessão. | Testes unitários (API simulada) e testes reais opcionais. |
| Fotos das unidades (V9) | Continuam no bucket privado. Só viram públicas quando um administrador escolhe UMA unidade no anúncio: o app faz uma cópia pública daquela foto. A API pública só devolve essas fotos enquanto aquela unidade está disponível; vendida ou reservada, as fotos somem do anúncio. | Testes de banco (unidade de outra condição recusada, fotos ocultas após a venda). |
| Contatos da loja (V9) | Tabela de uma linha, leitura pública só pela função `mkt_contact`; edição só pela equipe, com validação (telefone 10–15 dígitos, link do Instagram) e auditoria. | Testes de banco e E2E. |

Pendências específicas da V8: validar o uso comercial das imagens da TCGdex (o projeto não publica termos para as imagens, que pertencem à The Pokémon Company/Nintendo); aplicar a migration de storage `20261125000200` no Supabase; configurar o rewrite de SPA na hospedagem.

## 1. Problemas encontrados e corrigidos (V7)

| Item | Risco | Correção |
|---|---|---|
| API antiga dos leilões (V1–V5) ainda liberada para `anon`/`authenticated` (`list_auctions`, `place_bid`, `admin_*`, `get_settings`…) | Qualquer visitante lia configurações (chave Pix) e qualquer conta criada podia chamar funções antigas | Migration `20261123000100`: `revoke execute` de todas essas funções e `revoke all` das tabelas antigas para `anon`/`authenticated`. Os dados continuam no banco. |
| Políticas antigas permitiam leitura pública de `auctions`, `lots`, `cards`, `app_settings`, `pokemon` | Exposição de dados antigos | Sem privilégio de tabela, as políticas deixam de valer para esses papéis. |
| `profiles` aceitava `update` direto via API (política "own") | Alterar dados de perfil fora das funções | `revoke insert, update, delete on profiles`; a troca de papel continua protegida pelo gatilho e só administradores liberam acesso. |
| Bucket antigo `card-images` público e upload de comprovantes aberto a qualquer conta | Exposição de fotos antigas; upload indevido | Migration `20261123000200` (só no Supabase): bucket privado e remoção da política de upload. |
| Função de importação de planilha ainda executável | Funcionalidade removida continuava acessível | `revoke execute on inv_import` (a tela foi removida). |
| Senha fixa `gimmy2026` nos perfis de demonstração | Credencial no código | Perfis de demonstração sem senha; só entram pelos botões sinalizados do modo DEMO. |
| Fotos podiam apontar para qualquer URL externa | Rastreamento por imagem externa | O frontend só exibe fotos do bucket privado (URL assinada), `data:image/` (demo) ou `blob:`. |
| Script inline no `index.html` impedia uma CSP restritiva | XSS com mais impacto | Script de tema movido para `/theme-init.js`; build de produção recebe `Content-Security-Policy` sem `unsafe-inline` em scripts e com origens limitadas ao site e ao Supabase. Testado com `vite preview`: banco, imagens e sessão funcionam. |
| Categoria "compra de cartas" podia virar despesa duplicada | Lucro e gastos contados duas vezes | `fin_record_expense` recusa `cartas` (`USE_ACQUISITION`); compras de cartas só entram por aquisições. |

## 2. Controles verificados (com teste automatizado)

- Rotas privadas: sem sessão, qualquer página leva ao login; conta fora da equipe vê "Acesso não liberado" (E2E).
- Banco: todas as funções exigem `require_team()`; tabelas novas só têm leitura para administradores (RLS) e nenhuma escrita direta (teste de banco com `set role authenticated`).
- Operações atômicas com trava das unidades (`FOR UPDATE`), índice único contra venda dupla da mesma unidade, `client_key` contra clique duplo (testes de banco).
- Estoque nunca negativo: cada unidade é uma linha; vender ou trocar unidade indisponível falha (`UNIT_UNAVAILABLE`); a tela não deixa escolher mais unidades do que existem (E2E).
- Valores: negativos, zero em despesas, acima de R$ 9.999.999 e datas futuras são recusados no servidor; quantidades limitadas.
- Sem exclusão silenciosa: vendas, compras e despesas são canceladas com estorno; o histórico guarda quem, quando, antes e depois.
- Segredos: o repositório tem só `.env.example` (vazio); `.env*.local` está no `.gitignore`; nenhuma `service_role` no frontend; `npm audit --omit=dev`: 0 vulnerabilidades em 23/11/2026.
- Logout limpa a sessão; acessar uma página depois do logout volta ao login (E2E).

## 3. Riscos que dependem da infraestrutura (ainda não configurada)

1. **Cadastro público no Supabase Auth**: desativar *Allow new users to sign up*. Mesmo ligado, a conta criada não acessa nada (papel `participant`), mas é melhor não existir.
2. **Cabeçalhos HTTP** no provedor de hospedagem: `Strict-Transport-Security`, `X-Frame-Options: DENY` (ou `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`. `frame-ancestors` não funciona via `<meta>`.
3. **Sessão no navegador**: o supabase-js guarda o token no `localStorage` (padrão do Supabase). Mitigado pela CSP; exige cuidado com extensões e computadores compartilhados.
4. **SMTP próprio** para convites e recuperação de senha (o SMTP padrão do Supabase tem limite baixo).
5. **Senhas fortes e MFA**: o Supabase permite exigir tamanho mínimo e ativar MFA (TOTP). Recomendado para os três administradores.
6. **Backups**: ativar backups do projeto Supabase (o plano gratuito tem retenção curta).
7. **Revisar logs de acesso** do Supabase periodicamente.

## 4. Privacidade (LGPD)

- **Dados tratados**: nome, e-mail e senha (com o provedor) dos administradores; registro de operações com o nome de quem fez. Nenhum CPF, endereço, telefone ou dado de clientes é pedido.
- **Campo legado**: `profiles.whatsapp` existe desde a V1 e não é pedido nem exibido na V7.
- **Campos livres** (descrição, observações) podem receber dados de terceiros se alguém digitar: orientar a equipe a evitar isso.
- **Dados antigos dos leilões**: tabelas com endereços e comprovantes continuam no banco, sem acesso pela API. Como nada foi publicado em produção, devem estar vazias; se houver dados reais, decidir retenção e exclusão.
- **Política de privacidade**: `/privacidade`, acessível antes do login, com os campos pendentes marcados `[A PREENCHER]`.

## 5. Pendências que exigem decisão da Gimmy Cards ou análise jurídica

- Razão social, CNPJ (se houver), endereço e contato oficial de privacidade (encarregado).
- Base legal do tratamento dos dados de cada administrador (vínculo com a Gimmy Cards).
- Prazo de retenção dos registros financeiros, com orientação de contador.
- Procedimento e responsável por incidentes de segurança (art. 48 da LGPD).
- Transferência internacional de dados (região do Supabase e da hospedagem).
- Revisão jurídica do texto da política antes do uso em produção. Este trabalho não afirma conformidade integral com a LGPD.
