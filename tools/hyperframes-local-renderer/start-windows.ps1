$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Stop-Setup([string]$message) {
  Write-Host ''
  Write-Host $message -ForegroundColor Red
  Write-Host 'No PROMORA or Production settings have been changed.' -ForegroundColor DarkGray
  exit 1
}

Write-Host 'PROMORA HyperFrames — one-click Windows setup' -ForegroundColor Cyan
Write-Host 'This starts a local-only renderer on this computer. It does not use a paid API.'
Write-Host ''

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Stop-Setup 'Node.js 22.19+ is required. Install the current Node.js 22 LTS or newer, then double-click this file again.'
}
$nodeVersionText = (& node -p 'process.versions.node').Trim()
try { $nodeVersion = [version]$nodeVersionText } catch { Stop-Setup 'Could not read the installed Node.js version.' }
if ($nodeVersion -lt [version]'22.19.0') {
  Stop-Setup "Node.js $nodeVersionText is too old. Install Node.js 22.19 or newer, then run this file again."
}

foreach ($tool in @('ffmpeg', 'ffprobe')) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    Stop-Setup "$tool was not found on PATH. Install FFmpeg (including FFprobe), reopen this window, and run this file again."
  }
}

$originInput = Read-Host 'Paste the exact PROMORA Preview URL shown on Draft PR #63 (required)'
if ([string]::IsNullOrWhiteSpace($originInput)) {
  Stop-Setup 'A Preview URL is required. Copy the current PR #63 Preview URL and run setup again.'
}
try {
  $originUri = [Uri]$originInput.Trim()
  if (-not $originUri.IsAbsoluteUri -or $originUri.UserInfo) { throw 'Invalid URL' }
  $isLocalHttp = ($originUri.Scheme -eq 'http' -and ($originUri.Host -eq 'localhost' -or $originUri.Host -eq '127.0.0.1'))
  if ($originUri.Scheme -ne 'https' -and -not $isLocalHttp) { throw 'Use HTTPS, except localhost development.' }
  if ($originUri.AbsolutePath -ne '/' -or $originUri.Query -or $originUri.Fragment) { throw 'Provide an origin only, without path, query, or fragment.' }
  $allowedOrigin = $originUri.GetLeftPart([System.UriPartial]::Authority)
} catch {
  Stop-Setup 'That URL is not a valid origin. Paste the exact HTTPS Preview origin, without a path or trailing slash.'
}

if (-not (Test-Path (Join-Path $root 'node_modules/hyperframes'))) {
  Write-Host 'Installing the pinned local renderer package…' -ForegroundColor Yellow
  & npm install --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Stop-Setup 'Package installation failed. Check your internet connection and try again.' }
}

Write-Host 'Checking the renderer security tests…' -ForegroundColor Yellow
& npm test
if ($LASTEXITCODE -ne 0) { Stop-Setup 'Renderer tests failed. The local service will not be started.' }

Write-Host 'Running the real MP4/FFprobe acceptance check…' -ForegroundColor Yellow
& npm run acceptance
if ($LASTEXITCODE -ne 0) { Stop-Setup 'Local MP4 acceptance failed. The local service will not be started.' }

$token = (& node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))").Trim()
if ($LASTEXITCODE -ne 0 -or $token.Length -lt 64) { Stop-Setup 'Could not generate a secure local token.' }

$env:PROMORA_RENDER_TOKEN = $token
$env:PROMORA_ALLOWED_ORIGIN = $allowedOrigin

try {
  try {
    Set-Clipboard -Value $token
    Write-Host 'A fresh private renderer token has been copied to your clipboard.' -ForegroundColor Green
  } catch {
    Write-Host 'Copy this token into Video Studio. Do not share it:' -ForegroundColor Yellow
    Write-Host $token
  }

  Write-Host ''
  Write-Host "Allowed PROMORA origin: $allowedOrigin" -ForegroundColor Green
  Write-Host 'Keep this window open while using Video Studio.' -ForegroundColor Green
  Write-Host 'In the PR #63 Preview, open Video Studio > HyperFrames, paste the clipboard token, and click Render.'
  Write-Host 'If Chrome asks for Loopback Network Access, allow it only for this PROMORA Preview site.'
  Write-Host 'Press Ctrl+C in this window when you are finished.'
  Write-Host ''

  & npm start
  if ($LASTEXITCODE -ne 0) { Write-Host 'The local renderer stopped with an error.' -ForegroundColor Red }
} finally {
  Remove-Item Env:PROMORA_RENDER_TOKEN -ErrorAction SilentlyContinue
  Remove-Item Env:PROMORA_ALLOWED_ORIGIN -ErrorAction SilentlyContinue
  $token = $null
}