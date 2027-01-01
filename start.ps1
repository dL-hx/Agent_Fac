#requires -Version 5.1
<#
  start.ps1 - start the OpenBOT backend (FastAPI) and frontend (Vite dev server).
  Called by start.cmd. Both services run in the background; use stop.cmd to stop them.
  State (PIDs, ports, logs) is kept in .run\ next to this script.
#>
$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot
if (-not $Root) { $Root = Split-Path -Parent $MyInvocation.MyCommand.Path }
$RunDir = Join-Path $Root '.run'
$BackendPidFile = Join-Path $RunDir 'backend.pid'
$FrontendPidFile = Join-Path $RunDir 'frontend.pid'
$BackendPortFile = Join-Path $RunDir 'backend.port'
$FrontendPortFile = Join-Path $RunDir 'frontend.port'
$BackendLog = Join-Path $RunDir 'backend.log'
$BackendErrLog = Join-Path $RunDir 'backend.err.log'
$FrontendLog = Join-Path $RunDir 'frontend.log'
$FrontendErrLog = Join-Path $RunDir 'frontend.err.log'

function Fail {
  param([string]$Message)
  Write-Host "ERROR: $Message" -ForegroundColor Red
  exit 1
}

# Load KEY=VALUE pairs from .env without overriding variables already set in the environment.
function Import-DotEnv {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return }
  foreach ($raw in @(Get-Content -LiteralPath $Path -Encoding UTF8)) {
    $line = $raw.Trim()
    if ($line.Length -eq 0 -or $line.StartsWith('#')) { continue }
    if ($line.StartsWith('export ')) { $line = $line.Substring(7).Trim() }
    $eq = $line.IndexOf('=')
    if ($eq -lt 1) { continue }
    $key = $line.Substring(0, $eq).Trim()
    if ($key -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') { continue }
    $val = $line.Substring($eq + 1).Trim()
    if ($val.Length -ge 2 -and (
        ($val.StartsWith('"') -and $val.EndsWith('"')) -or
        ($val.StartsWith("'") -and $val.EndsWith("'")))) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    if ($null -eq [Environment]::GetEnvironmentVariable($key, 'Process')) {
      [Environment]::SetEnvironmentVariable($key, $val, 'Process')
    }
  }
}

function Get-Port {
  param([string]$Name, [int]$Default)
  $raw = [Environment]::GetEnvironmentVariable($Name, 'Process')
  if ([string]::IsNullOrWhiteSpace($raw)) { return $Default }
  $n = 0
  if (-not [int]::TryParse($raw.Trim(), [ref]$n) -or $n -lt 1 -or $n -gt 65535) {
    Fail "$Name must be a port number between 1 and 65535 (got '$raw')."
  }
  return $n
}

function Get-Listener {
  param([int]$Port)
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) { return [int]$conn.OwningProcess }
  return $null
}

function Test-Backend {
  param([int]$Port)
  try {
    $r = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
    return ($r.ok -eq $true)
  } catch {
    return $false
  }
}

function Test-Frontend {
  param([int]$Port)
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 3
    return ($r.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Wait-For {
  param([scriptblock]$Condition, [int]$TimeoutSeconds)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (& $Condition) { return $true }
    Start-Sleep -Milliseconds 400
  }
  return [bool](& $Condition)
}

function Show-LogTail {
  param([string]$Path, [int]$Lines = 15)
  if (-not (Test-Path -LiteralPath $Path)) { return }
  $tail = @(Get-Content -LiteralPath $Path -Tail $Lines -ErrorAction SilentlyContinue)
  if ($tail.Count -eq 0) { return }
  Write-Host "--- $(Split-Path -Leaf $Path) ---"
  foreach ($line in $tail) { Write-Host $line }
}

function Stop-Tree {
  param([int]$ProcessId)
  if ($ProcessId -gt 0 -and $ProcessId -ne $PID) {
    try {
      Start-Process -FilePath 'taskkill.exe' -ArgumentList @('/PID', "$ProcessId", '/T', '/F') `
        -WindowStyle Hidden -Wait -ErrorAction SilentlyContinue | Out-Null
    } catch { }
  }
}

function Save-ServiceState {
  param([string]$PidFile, [string]$PortFile, [int]$Port, $Launcher)
  $listener = Get-Listener $Port
  if ($Launcher) {
    $ids = @([int]$Launcher.Id)
    if ($listener -and ($ids -notcontains [int]$listener)) { $ids += [int]$listener }
    Set-Content -LiteralPath $PidFile -Value ($ids -join "`r`n") -Encoding ASCII
  } elseif (-not (Test-Path -LiteralPath $PidFile) -and $listener) {
    Set-Content -LiteralPath $PidFile -Value "$listener" -Encoding ASCII
  }
  Set-Content -LiteralPath $PortFile -Value "$Port" -Encoding ASCII
}

$VenvDir = Join-Path $Root '.venv'
$Python = Join-Path $VenvDir 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $Python)) {
  Fail 'Missing .venv. See README-CrewAI.md for setup.'
}
# The venv launcher only checks that python.exe exists, so a venv whose base
# interpreter was removed still passes Test-Path. Make sure it really runs.
$pythonVersion = $null
try {
  $pythonVersion = & $Python -c 'import sys; sys.stdout.write(sys.version.split()[0])' 2>$null
} catch { $pythonVersion = $null }
if ($LASTEXITCODE -ne 0 -or -not $pythonVersion) {
  Fail "The virtual environment at .venv is not usable (its base interpreter is missing or broken). Recreate it: python -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt"
}
# Run the backend from inside the venv so child processes (crewai, uv, python)
# resolve to .venv\Scripts as well.
$env:VIRTUAL_ENV = $VenvDir
$venvScripts = Join-Path $VenvDir 'Scripts'
if (($env:PATH -split ';') -notcontains $venvScripts) {
  $env:PATH = "$venvScripts;$env:PATH"
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'frontend\node_modules\vite\bin\vite.js'))) {
  Fail 'Missing frontend dependencies. Run: npm.cmd --prefix frontend ci'
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'frontend\dist\index.html'))) {
  Fail 'Missing frontend build (frontend\dist). Run: npm.cmd --prefix frontend run build'
}
$Npm = $null
$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if ($npmCmd) { $Npm = $npmCmd.Source }
if (-not $Npm) {
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($nodeCmd) {
    $candidate = Join-Path (Split-Path -Parent $nodeCmd.Source) 'npm.cmd'
    if (Test-Path -LiteralPath $candidate) { $Npm = $candidate }
  }
}
if (-not $Npm) {
  Fail 'npm.cmd was not found. Install Node.js 22.12+ and reopen the terminal.'
}

Import-DotEnv (Join-Path $Root '.env')
$backendPort = Get-Port 'OPENBOT_PORT' 5173
$frontendPort = Get-Port 'OPENBOT_FRONTEND_PORT' 5174
if ($frontendPort -eq $backendPort) {
  Fail "OPENBOT_FRONTEND_PORT ($frontendPort) must be different from backend port OPENBOT_PORT ($backendPort)."
}
if (-not $env:OPENBOT_BACKEND) { $env:OPENBOT_BACKEND = "http://127.0.0.1:$backendPort" }
$env:OPENBOT_FRONTEND_PORT = "$frontendPort"

New-Item -ItemType Directory -Force -Path $RunDir | Out-Null

$backendListener = Get-Listener $backendPort
$backendRunning = $false
if ($backendListener) {
  if (Test-Backend $backendPort) {
    $backendRunning = $true
  } else {
    Fail "Port $backendPort is already in use (PID $backendListener) but the backend health check failed. Run stop.cmd or free the port first."
  }
}
$frontendListener = Get-Listener $frontendPort
$frontendRunning = $false
if ($frontendListener) {
  if (Test-Frontend $frontendPort) {
    $frontendRunning = $true
  } else {
    Fail "Port $frontendPort is already in use (PID $frontendListener) but the frontend dev server did not respond. Run stop.cmd or free the port first."
  }
}

$backendLauncher = $null
if (-not $backendRunning) {
  Write-Host "Starting backend on http://127.0.0.1:$backendPort ..."
  $backendLauncher = Start-Process -FilePath $Python -ArgumentList 'backend\server.py' `
    -WorkingDirectory $Root -RedirectStandardOutput $BackendLog -RedirectStandardError $BackendErrLog `
    -WindowStyle Hidden -PassThru
  if (-not (Wait-For { Test-Backend $backendPort } 25)) {
    Stop-Tree $backendLauncher.Id
    Show-LogTail $BackendErrLog
    Show-LogTail $BackendLog
    Fail "Backend did not pass the health check at http://127.0.0.1:$backendPort within 25 seconds."
  }
}

$frontendLauncher = $null
if (-not $frontendRunning) {
  Write-Host "Starting frontend dev server on http://127.0.0.1:$frontendPort ..."
  $viteArgs = @('--prefix', 'frontend', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', "$frontendPort", '--strictPort')
  $frontendLauncher = Start-Process -FilePath $Npm -ArgumentList $viteArgs `
    -WorkingDirectory $Root -RedirectStandardOutput $FrontendLog -RedirectStandardError $FrontendErrLog `
    -WindowStyle Hidden -PassThru
  if (-not (Wait-For { Test-Frontend $frontendPort } 30)) {
    Stop-Tree $frontendLauncher.Id
    if ($backendLauncher) { Stop-Tree $backendLauncher.Id }
    Show-LogTail $FrontendErrLog
    Show-LogTail $FrontendLog
    Fail "Frontend dev server did not respond at http://127.0.0.1:$frontendPort within 30 seconds."
  }
}

Save-ServiceState $BackendPidFile $BackendPortFile $backendPort $backendLauncher
Save-ServiceState $FrontendPidFile $FrontendPortFile $frontendPort $frontendLauncher

Write-Host ''
if ($backendRunning -and $frontendRunning) {
  Write-Host 'OpenBOT is already running (nothing was restarted).' -ForegroundColor Green
} else {
  Write-Host 'OpenBOT is running:' -ForegroundColor Green
}
Write-Host "  Frontend (Vite dev): http://127.0.0.1:$frontendPort/"
Write-Host "  Backend  (FastAPI) : http://127.0.0.1:$backendPort/  (API + built UI, /api/health)"
if (-not $backendRunning) { Write-Host "  Backend log : $BackendLog" }
if (-not $frontendRunning) { Write-Host "  Frontend log: $FrontendLog" }
Write-Host '  Stop both services with stop.cmd'
exit 0
