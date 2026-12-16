# Publica a 2.0 em https://led.smartvideo.tech/beta/ (a raiz / com a 1.6.0 nao e tocada).
# Uso: powershell -ExecutionPolicy Bypass -File scripts/deploy-beta.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$remote = 'stockroom-vps'
$target = '/var/www/led-calculator-beta'

# build web limpo (um dist/ deixado pelo tauri build nao tem a meta CSP)
if (Test-Path dist) { Remove-Item dist -Recurse -Force }
Remove-Item Env:TAURI_ENV_PLATFORM -ErrorAction SilentlyContinue
$env:VITE_BASE = '/beta/'
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'build falhou' }
} finally {
  Remove-Item Env:VITE_BASE -ErrorAction SilentlyContinue
}

if (-not (Select-String -Path dist/index.html -Pattern 'Content-Security-Policy' -Quiet)) { throw 'dist/index.html sem meta CSP' }
if (-not (Select-String -Path dist/manifest.webmanifest -Pattern '"/beta/"' -Quiet)) { throw 'manifest sem /beta/' }

ssh $remote "mkdir -p $target && rm -rf $target/*"
if ($LASTEXITCODE -ne 0) { throw 'limpeza remota falhou' }
$items = (Get-ChildItem dist).FullName
scp -r $items "${remote}:$target/"
if ($LASTEXITCODE -ne 0) { throw 'scp falhou' }
ssh $remote "chown -R root:root $target && chmod -R a+rX $target && find $target -type f | wc -l"
if ($LASTEXITCODE -ne 0) { throw 'permissoes remotas falharam' }
Write-Host "beta publicada em https://led.smartvideo.tech/beta/"
