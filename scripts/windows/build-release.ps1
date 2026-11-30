<#
.SYNOPSIS
    Builds a signed-ready Windows portable release artifact into release-artifacts/v<version>/.

.DESCRIPTION
    1. Automatically loads MY_SCHEDULE_UPDATE_PUBKEY from %USERPROFILE%\.my-schedule-release\public.b64
       if not already set in the environment.
    2. Invokes scripts/windows/package-portable-windows.ps1 to produce the clean portable ZIP.
    3. Stages the ZIP in release-artifacts/v<version>/MyScheduleApp-v<version>-windows-x64-portable.zip.
    4. Optionally generates and signs latest.json + latest.json.sig when -Sign is passed.

.EXAMPLE
    pwsh -File scripts/windows/build-release.ps1
    pwsh -File scripts/windows/build-release.ps1 -Sign -Notes "Added features and fixed bugs."
#>

param(
    [switch]$Sign,
    [string]$Notes = "",
    [string]$PrivateKey = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
Set-Location $RepoRoot

$DefaultPubKeyFile = Join-Path $env:USERPROFILE ".my-schedule-release\public.b64"
if (-not $env:MY_SCHEDULE_UPDATE_PUBKEY -and (Test-Path $DefaultPubKeyFile)) {
    $env:MY_SCHEDULE_UPDATE_PUBKEY = (Get-Content $DefaultPubKeyFile -Raw).Trim()
    Write-Host "==> Loaded MY_SCHEDULE_UPDATE_PUBKEY from $DefaultPubKeyFile" -ForegroundColor Cyan
}

if (-not $env:MY_SCHEDULE_UPDATE_PUBKEY) {
    Write-Warning "MY_SCHEDULE_UPDATE_PUBKEY is not set. This build will NOT be able to verify self-updates."
    Write-Warning "Run 'npm run release:keygen' first to generate your signing keypair."
}

$TauriConf = Get-Content (Join-Path $RepoRoot "src-tauri/tauri.conf.json") -Raw | ConvertFrom-Json
$Version = $TauriConf.version
if (-not $Version) {
    throw "Unable to read version from src-tauri/tauri.conf.json"
}

& (Join-Path $PSScriptRoot "package-portable-windows.ps1")

$ProducedZip = Join-Path $RepoRoot "release-artifacts\MyScheduleApp-v$Version-windows-x64-portable.zip"
if (-not (Test-Path $ProducedZip)) {
    throw "Expected Windows portable ZIP not found at $ProducedZip"
}

$ReleaseDir = Join-Path $RepoRoot "release-artifacts\v$Version"
New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null

$FinalZip = Join-Path $ReleaseDir "MyScheduleApp-v$Version-windows-x64-portable.zip"
Copy-Item -Path $ProducedZip -Destination $FinalZip -Force

Write-Host ""
Write-Host "==> Staged Windows release artifact: $FinalZip" -ForegroundColor Green

if ($Sign -or -not [string]::IsNullOrWhiteSpace($PrivateKey)) {
    $ManifestArgs = @("scripts/release/release-tool.mjs", "manifest", "--dir", $ReleaseDir, "--version", $Version)
    if (-not [string]::IsNullOrWhiteSpace($Notes)) {
        $ManifestArgs += @("--notes", $Notes)
    }
    if (-not [string]::IsNullOrWhiteSpace($PrivateKey)) {
        $ManifestArgs += @("--private-key", $PrivateKey)
    }
    $global:LASTEXITCODE = 0
    & node @ManifestArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Manifest signing failed with exit code $LASTEXITCODE"
    }
} else {
    Write-Host ""
    Write-Host "Next step: once you also place the Linux .AppImage in $ReleaseDir, run:" -ForegroundColor Yellow
    Write-Host "  npm run release:manifest -- --dir `"$ReleaseDir`" --notes `"Your release notes`""
}
