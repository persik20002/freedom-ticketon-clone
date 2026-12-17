# Starts the local site and a Cloudflare quick tunnel, then prints the public URL.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\start-public.ps1
Set-Location (Split-Path $PSScriptRoot -Parent)
$logDir = Join-Path (Get-Location) ".tools\logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$serverUp = $false
try {
  $r = Invoke-WebRequest -Uri "http://127.0.0.1:3000/ru/" -UseBasicParsing -TimeoutSec 3
  if ($r.StatusCode -eq 200) { $serverUp = $true }
} catch { }

if (-not $serverUp) {
  $node = "C:\Program Files\nodejs\node.exe"
  if (-not (Test-Path $node)) { $node = "node" }
  Start-Process -FilePath $node -ArgumentList @('src/server.js') -WorkingDirectory (Get-Location) -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logDir 'server.out.log') -RedirectStandardError (Join-Path $logDir 'server.err.log') | Out-Null
  Start-Sleep -Seconds 2
  Write-Host "Local server started: http://127.0.0.1:3000/ru/"
} else {
  Write-Host "Local server already running: http://127.0.0.1:3000/ru/"
}

$cf = Join-Path (Get-Location) ".tools\cloudflared.exe"
if (-not (Test-Path $cf)) {
  Write-Host "cloudflared.exe not found. Download it to .tools\cloudflared.exe"
  exit 1
}
$err = Join-Path $logDir 'cloudflared.err.log'
Remove-Item -LiteralPath $err -ErrorAction SilentlyContinue
Start-Process -FilePath $cf -ArgumentList @('tunnel', '--url', 'http://127.0.0.1:3000', '--no-autoupdate') -WindowStyle Hidden `
  -RedirectStandardError $err -RedirectStandardOutput (Join-Path $logDir 'cloudflared.out.log') | Out-Null

for ($i = 0; $i -lt 25; $i++) {
  Start-Sleep -Seconds 2
  $c = Get-Content $err -Raw -ErrorAction SilentlyContinue
  if ($c -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
    Write-Host "Public URL: $($Matches[0])/ru/"
    exit 0
  }
}
Write-Host "Tunnel URL not found yet. Check .tools\logs\cloudflared.err.log"
