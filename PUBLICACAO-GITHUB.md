# Gimmy Cards — atualizar o repositório existente

Repo: https://github.com/lorenzo-or7/gimmy-cards

O ZIP deste diretório contém **nova versão do código**, sem `.git` ou `node_modules`. Não crie um repositório novo; preserve o histórico do existente.

## GitHub Pages — DEMO

O workflow `.github/workflows/pages.yml` compila em Node 24 usando a base `/gimmy-cards/` e cria `404.html` para links internos React Router. Sem variáveis do Supabase, a aplicação usa dados fictícios locais. **Não representa estoque ou preços reais sincronizados.**

Para uso real, são necessários Supabase configurado, migrations, storage, RLS, Auth e configuração de ambiente; nunca publique a `service_role`. GitHub Pages hospeda somente frontend. Não migre dados reais automaticamente.

## Atualização no PowerShell

1. Extraia este ZIP.
2. Clone o repositório existente em pasta separada; preserve `.git`.
3. Crie branch de backup do código antigo.
4. Substitua arquivos de trabalho pelos arquivos deste ZIP, **sem substituir a pasta `.git`**.
5. Execute `git add -A`, commit e push no branch `main`.

O script `ATUALIZAR-GITHUB.ps1` automatiza isso. Ele clona para uma pasta nova, verifica pendências e cria backup local antes do push.

## Ativar publicação

Repositório → Settings → Pages → Source: GitHub Actions. Depois verifique a aba Actions.

Endereço previsto: https://lorenzo-or7.github.io/gimmy-cards/
