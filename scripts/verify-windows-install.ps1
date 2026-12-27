<#
.SYNOPSIS
  Verifies Menova Local Windows x64 NSIS installation, first launch SQLite persistence,
  upgrade retention, and uninstall data preservation (%APPDATA%\Menova Local).

.EXAMPLE
  .\scripts\verify-windows-install.ps1 -InstallerPath ".\release\Menova Local-0.1.0-win-x64.exe" -RunUpgradeCheck
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$InstallerPath,

  [string]$InstallDir = "$env:LOCALAPPDATA\Programs\Menova Local-Verify",

  [switch]$RunUpgradeCheck
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $InstallerPath)) {
  throw "Installer not found: $InstallerPath"
}

$resolvedInstaller = (Resolve-Path $InstallerPath).Path
$userDataDir = Join-Path $env:APPDATA 'Menova Local'
$dbPath = Join-Path $userDataDir 'data\menova.db'
$logsDir = Join-Path $userDataDir 'logs'
$exePath = Join-Path $InstallDir 'Menova Local.exe'
$uninstallerPath = Join-Path $InstallDir 'Uninstall Menova Local.exe'

Write-Host "1. Cleaning previous verification install dir ($InstallDir)..."
if (Test-Path $InstallDir) {
  Remove-Item -Recurse -Force $InstallDir
}

Write-Host "2. Running silent NSIS fresh installation..."
$installProc = Start-Process -FilePath $resolvedInstaller -ArgumentList "/S", "/D=$InstallDir" -Wait -PassThru
if ($installProc.ExitCode -ne 0) {
  throw "NSIS installer failed with exit code $($installProc.ExitCode)"
}
if (-not (Test-Path $exePath)) {
  throw "Packaged executable missing after install: $exePath"
}

function Launch-And-Verify-Menova([string]$phaseLabel) {
  Write-Host "   Launching Menova Local ($phaseLabel)..."
  $proc = Start-Process -FilePath $exePath -PassThru
  $deadline = (Get-Date).AddSeconds(25)
  while ((Get-Date) -lt $deadline) {
    if ((Test-Path $dbPath) -and (Get-ChildItem $logsDir -Filter "*.log" -ErrorAction SilentlyContinue)) {
      break
    }
    Start-Sleep -Milliseconds 500
    if ($proc.HasExited) {
      throw "Menova Local exited prematurely ($phaseLabel) with code $($proc.ExitCode)"
    }
  }

  Start-Sleep -Seconds 3
  if ($proc.HasExited) {
    throw "Menova Local crashed shortly after launch ($phaseLabel) with code $($proc.ExitCode)"
  }

  $memMb = [math]::Round($proc.WorkingSet64 / 1MB, 1)
  Write-Host "   Process alive (PID=$($proc.Id), WorkingSet=${memMb} MB). Stopping cleanly..."
  $null = $proc.CloseMainWindow()
  if (-not $proc.WaitForExit(10000)) {
    Stop-Process -Id $proc.Id -Force
  }

  if (-not (Test-Path $dbPath)) {
    throw "SQLite database was not initialized at $dbPath during $phaseLabel"
  }
  $dbBytes = (Get-Item $dbPath).Length
  Write-Host "   Verified persistent database: $dbPath ($dbBytes bytes)"
  return $dbBytes
}

$initialBytes = Launch-And-Verify-Menova "Fresh Install"

if ($RunUpgradeCheck) {
  Write-Host "3. Simulating in-place upgrade over existing installation..."
  $upgradeProc = Start-Process -FilePath $resolvedInstaller -ArgumentList "/S", "/D=$InstallDir" -Wait -PassThru
  if ($upgradeProc.ExitCode -ne 0) {
    throw "NSIS upgrade failed with exit code $($upgradeProc.ExitCode)"
  }
  $postUpgradeBytes = Launch-And-Verify-Menova "Post-Upgrade Launch"
  if ($postUpgradeBytes -lt $initialBytes) {
    throw "Database shrank unexpectedly after upgrade ($postUpgradeBytes < $initialBytes)"
  }
}

Write-Host "4. Running silent uninstaller and verifying customer data retention..."
if (-not (Test-Path $uninstallerPath)) {
  throw "Uninstaller missing at $uninstallerPath"
}
$uninstProc = Start-Process -FilePath $uninstallerPath -ArgumentList "/S" -Wait -PassThru
if ($uninstProc.ExitCode -ne 0) {
  throw "Uninstaller exited with code $($uninstProc.ExitCode)"
}

if (-not (Test-Path $dbPath)) {
  throw "CRITICAL: Uninstaller deleted existing customer database at $dbPath!"
}

Write-Host "SUCCESS: Install, DB initialization, upgrade survival, and uninstall data retention verified."
