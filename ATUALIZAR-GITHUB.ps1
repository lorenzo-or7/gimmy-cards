# Execute dentro da pasta extraida. Requer git e acesso ao GitHub.
$ErrorActionPreference = 'Stop'
$repoUrl = 'https://github.com/lorenzo-or7/gimmy-cards.git'
$source = (Resolve-Path $PSScriptRoot).Path
$parent = Split-Path $source -Parent
$target = Join-Path $parent 'gimmy-cards-repositorio-atualizado'
if (Test-Path $target) { throw "Pasta de destino ja existe: $target. Renomeie/remova-a antes de repetir." }
& git clone $repoUrl $target
if ($LASTEXITCODE -ne 0) { throw 'Falha ao clonar. Nenhum arquivo remoto foi alterado.' }
Push-Location $target
try {
    & git switch main
    if ($LASTEXITCODE -ne 0) { throw 'Branch main nao encontrada.' }
    $dirty = (& git status --porcelain)
    if ($dirty) { throw 'Clone nao esta limpo.' }
    $backup = 'backup-antes-atualizacao-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    & git branch $backup
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar backup.' }
    Write-Host "Backup local: $backup"
    # Limpa conteudo antigo, preservando .git e historico.
    Get-ChildItem -Force | Where-Object { $_.Name -ne '.git' } | Remove-Item -Recurse -Force
    Get-ChildItem -Force $source | Where-Object { $_.Name -ne '.git' } | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $target -Recurse -Force
    }
    & git add -A
    if ($LASTEXITCODE -ne 0) { throw 'Falha no git add.' }
    & git diff --cached --stat
    Write-Host ''
    Write-Host 'CONFIRA O RESUMO ACIMA. Nenhum push foi feito.' -ForegroundColor Yellow
    Write-Host 'Quando estiver certo, execute, nesta pasta:'
    Write-Host 'git commit -m "Update Gimmy Cards marketplace and management"'
    Write-Host 'git push origin main'
} finally { Pop-Location }
