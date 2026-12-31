#requires -Version 5.1
<#
  stop.ps1 - stop the OpenBOT backend and frontend started by start.cmd.
  Uses the PIDs and ports recorded in .run\ plus listeners on the configured ports.
  Only processes that look like this project's backend / Vite dev server are terminated.
#>
$ErrorActionPreference = 'Stop'

$Root = $PSScriptRoot
if (-not $Root) { $Root = Split-Path -Parent $MyInvocation.MyCommand.Path }
$RunDir = Join-Path $Root '.run'
$BackendPidFile = Join-Path $RunDir 'backend.pid'
$FrontendPidFile = Join-Path $RunDir 'frontend.pid'
$BackendPortFile = Join-Path $RunDir 'backend.port'
$FrontendPortFile = Join-Path $RunDir 'frontend.port'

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

function Get-Listener {
  param([int]$Port)
  $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) { return [int]$conn.OwningProcess }
  return $null
}

function Get-ProcessInfo {
  param([int]$ProcessId)
  try {
    return Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction Stop
  } catch {
    return $null
  }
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

function Read-PidFile {
  param([string]$Path)
  $out = @()
  if (-not (Test-Path -LiteralPath $Path)) { return $out }
  foreach ($line in @(Get-Content -LiteralPath $Path -ErrorAction SilentlyContinue)) {
    $n = 0
    if ([int]::TryParse($line.Trim(), [ref]$n) -and $n -gt 0) { $out += $n }
  }
  return $out
}

function Read-PortSetting {
  param([string]$File, [string]$EnvName, [int]$Default)
  if (Test-Path -LiteralPath $File) {
    $raw = Get-Content -LiteralPath $File -ErrorAction SilentlyContinue | Select-Object -First 1
    $n = 0
    if ($raw -and [int]::TryParse($raw.Trim(), [ref]$n) -and $n -ge 1 -and $n -le 65535) { return $n }
  }
  $envVal = [Environment]::GetEnvironmentVariable($EnvName, 'Process')
  $n = 0
  if ($envVal -and [int]::TryParse($envVal.Trim(), [ref]$n) -and $n -ge 1 -and $n -le 65535) { return $n }
  return $Default
}

function Test-BackendProcess {
  param($Info)
  if (-not $Info -or -not $Info.CommandLine) { return $false }
  return ($Info.Name -match '^pythonw?\.exe$') -and ($Info.CommandLine -match 'backend[\\/]server\.py')
}

function Test-FrontendProcess {
  param($Info)
  if (-not $Info -or -not $Info.CommandLine) { return $false }
  if ($Info.Name -notmatch '^(node|cmd)\.exe$') { return $false }
  return [bool]($Info.CommandLine -match '(?i)(vite|--prefix\s+frontend\s+run\s+dev)')
}

function Stop-Service {
  param(
    [string]$Label,
    [int]$Port,
    [string]$PidFile,
    [string]$PortFile,
    [scriptblock]$IsOurs
  )
  $candidates = @()
  foreach ($id in @(Read-PidFile $PidFile)) {
    if ($candidates -notcontains $id) { $candidates += $id }
  }
  $listener = Get-Listener $Port
  if ($listener -and ($candidates -notcontains $listener)) { $candidates += $listener }

  $found = $false
  foreach ($id in $candidates) {
    $info = Get-ProcessInfo $id
    if (-not $info) { continue }
    if (-not (& $IsOurs $info)) {
      Write-Host "  skipping PID $id ($($info.Name)): not recognized as OpenBOT $Label" -ForegroundColor Yellow
      continue
    }
    $found = $true
    Write-Host "  stopping $Label (PID $id, $($info.Name))"
    Stop-Tree $id
  }

  $deadline = (Get-Date).AddSeconds(8)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-Listener $Port)) { break }
    Start-Sleep -Milliseconds 300
  }

  $remaining = Get-Listener $Port
  if ($remaining) {
    $info = Get-ProcessInfo $remaining
    if ($info -and (& $IsOurs $info)) {
      Write-Host "  retrying $Label listener (PID $remaining)"
      Stop-Tree $remaining
      Start-Sleep -Milliseconds 800
      $remaining = Get-Listener $Port
    }
  }

  if ($remaining) {
    $info = Get-ProcessInfo $remaining
    $name = 'unknown'
    if ($info) { $name = $info.Name }
    Write-Host "  ERROR: port $Port is still in use by PID $remaining ($name)" -ForegroundColor Red
    return $false
  }

  if (-not $found -and -not $listener) {
    Write-Host "  $Label is not running"
  }
  Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $PortFile -Force -ErrorAction SilentlyContinue
  return $true
}

Import-DotEnv (Join-Path $Root '.env')
$backendPort = Read-PortSetting $BackendPortFile 'OPENBOT_PORT' 5173
$frontendPort = Read-PortSetting $FrontendPortFile 'OPENBOT_FRONTEND_PORT' 5174

Write-Host 'Stopping OpenBOT services...'
try {
  $backendOk = Stop-Service -Label 'backend' -Port $backendPort -PidFile $BackendPidFile -PortFile $BackendPortFile -IsOurs ${function:Test-BackendProcess}
} catch {
  Write-Host "  ERROR stopping backend: $($_.Exception.Message)" -ForegroundColor Red
  $backendOk = $false
}
try {
  $frontendOk = Stop-Service -Label 'frontend' -Port $frontendPort -PidFile $FrontendPidFile -PortFile $FrontendPortFile -IsOurs ${function:Test-FrontendProcess}
} catch {
  Write-Host "  ERROR stopping frontend: $($_.Exception.Message)" -ForegroundColor Red
  $frontendOk = $false
}

if ($backendOk -and $frontendOk) {
  Write-Host 'OpenBOT services stopped.' -ForegroundColor Green
  exit 0
}
Write-Host 'Some OpenBOT services could not be stopped (see errors above).' -ForegroundColor Red
exit 1
