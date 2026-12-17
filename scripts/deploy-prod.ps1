# Publica a 2.0 em producao: https://led.smartvideo.tech/ (pasta /var/www/led-calculator).
# Antes da troca guarda a versao publicada em /root/backups/led-calculator-1.6.0-<data>.tgz (rollback no README).
# Uso: powershell -ExecutionPolicy Bypass -File scripts/deploy-prod.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$remote = 'stockroom-vps'
$target = '/var/www/led-calculator'

# build web limpo (um dist/ deixado pelo tauri build nao tem a meta CSP)
if (Test-Path dist) { Remove-Item dist -Recurse -Force }
Remove-Item Env:TAURI_ENV_PLATFORM -ErrorAction SilentlyContinue
$env:VITE_BASE = '/'
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'build falhou' }
} finally {
  Remove-Item Env:VITE_BASE -ErrorAction SilentlyContinue
}

if (-not (Select-String -Path dist/index.html -Pattern 'Content-Security-Policy' -Quiet)) { throw 'dist/index.html sem meta CSP' }
if (-not (Select-String -Path dist/manifest.webmanifest -Pattern '"start_url":"/"' -Quiet)) { throw 'manifest sem start_url /' }
if (Select-String -Path dist/manifest.webmanifest -Pattern '/beta/' -Quiet) { throw 'manifest com /beta/' }

# Envio atomico: sobe para $target.new e so depois troca as pastas (o site nunca fica vazio).
$staging = "$target.new"
$old = "$target.old"
ssh $remote "rm -rf $staging && mkdir -p $staging"
if ($LASTEXITCODE -ne 0) { throw 'preparacao remota falhou' }
$items = (Get-ChildItem dist).FullName
scp -r $items "${remote}:$staging/"
if ($LASTEXITCODE -ne 0) { throw 'scp falhou' }
ssh $remote "test -f $staging/index.html && chmod -R a+rX $staging"
if ($LASTEXITCODE -ne 0) { throw 'envio incompleto (sem index.html)' }

# Backup da versao publicada (1.6.0) antes da troca; sem backup nao ha troca.
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$backup = "/root/backups/led-calculator-1.6.0-$stamp.tgz"
ssh $remote "mkdir -p /root/backups && tar czf $backup -C /var/www led-calculator && tar tzf $backup >/dev/null && ls -la $backup"
if ($LASTEXITCODE -ne 0) { throw "backup falhou ($backup): troca cancelada" }

ssh $remote "rm -rf $old; mv $target $old && mv $staging $target && chown -R root:root $target && find $target -type f | wc -l"
if ($LASTEXITCODE -ne 0) { throw 'troca remota falhou' }
Write-Host "producao publicada em https://led.smartvideo.tech/ (backup: $backup)"
