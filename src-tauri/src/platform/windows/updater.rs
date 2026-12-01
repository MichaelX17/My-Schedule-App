use std::path::{Path, PathBuf};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use crate::errors::{AppError, AppResult};

pub const APPLY_SCRIPT_FILENAME: &str = "apply-update.ps1";

#[cfg(windows)]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Strips the Windows verbatim path prefix (`\\?\` or `\\?\UNC\`) returned by
/// `std::fs::canonicalize`, because Windows PowerShell 5.1 cmdlets such as `Join-Path`
/// fail with `PSArgumentNullException (drive is null)` when `$PSScriptRoot` starts with `\\?\`.
pub fn normalize_windows_path(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{unc}"))
    } else if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        path.to_path_buf()
    }
}

fn escape_ps_single_quoted(value: &str) -> String {
    value.replace('\'', "''")
}

fn resolve_powershell_exe() -> PathBuf {
    if let Ok(system_root) = std::env::var("SystemRoot") {
        let candidate = PathBuf::from(system_root)
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe");
        if candidate.is_file() {
            return candidate;
        }
    }
    PathBuf::from("powershell.exe")
}

/// Generates the Windows portable apply/rollback PowerShell helper script (supports both `.exe` and `.zip`).
///
/// Supports either `-TargetExe` (exact running executable path) or `-AppDir` (defaults to
/// `MyScheduleApp.exe` inside `-AppDir`), and never touches the adjacent `data\` folder.
pub fn build_apply_script(artifact_filename: &str) -> String {
    let target_version = crate::platform::resolve_target_version(artifact_filename, None);
    build_apply_script_with_version(artifact_filename, target_version.as_deref())
}

/// Generates the Windows portable apply/rollback PowerShell helper script with an explicit target version.
///
/// - Prefixed with a UTF-8 BOM so Windows PowerShell 5.1 reads non-ASCII paths cleanly.
/// - Normalizes `\\?\` verbatim paths defensively so `Join-Path` / `.NET` APIs never fail.
/// - Disables `Write-Progress` and uses `.NET ZipFile` (falling back to `Expand-Archive -LiteralPath`)
///   so hidden/headless PowerShell sessions never crash on console buffer access.
/// - Retries file swaps briefly after process exit to tolerate transient OS/antivirus locks.
/// - Updates the version token in the executable filename when running from a versioned `.exe`,
///   while preserving unversioned names such as `MyScheduleApp.exe`.
pub fn build_apply_script_with_version(
    artifact_filename: &str,
    target_version: Option<&str>,
) -> String {
    let escaped_artifact = escape_ps_single_quoted(artifact_filename);
    let normalized_version = crate::platform::resolve_target_version(artifact_filename, target_version)
        .unwrap_or_default();
    let escaped_version = escape_ps_single_quoted(&normalized_version);
    let is_zip = artifact_filename.to_ascii_lowercase().ends_with(".zip");

    let prepare_new_exe = if is_zip {
        format!(
            r#"$ZipPath = [System.IO.Path]::Combine($ScriptDir, '{escaped_artifact}')
$ExtractDir = [System.IO.Path]::Combine($ScriptDir, "extracted")
if (Test-Path -LiteralPath $ExtractDir) {{ Remove-Item -LiteralPath $ExtractDir -Recurse -Force }}
Write-UpdateLog "Extracting $ZipPath to $ExtractDir"
try {{
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $ExtractDir)
}} catch {{
    Write-UpdateLog "ZipFile extraction fallback to Expand-Archive: $($_.Exception.Message)"
    Expand-Archive -LiteralPath $ZipPath -DestinationPath $ExtractDir -Force
}}
$NewExe = [System.IO.Path]::Combine($ExtractDir, "MyScheduleApp.exe")
if (-not (Test-Path -LiteralPath $NewExe)) {{
    $DetectedExe = Get-ChildItem -LiteralPath $ExtractDir -Filter "*.exe" -Recurse | Select-Object -First 1
    if ($DetectedExe) {{ $NewExe = $DetectedExe.FullName }}
}}"#
        )
    } else {
        format!(
            r#"$ExtractDir = $null
$NewExe = [System.IO.Path]::Combine($ScriptDir, '{escaped_artifact}')"#
        )
    };

    format!(
        "\u{FEFF}# My Schedule App - Windows Portable Update Apply & Rollback Helper\r\n\
# Close My Schedule App before running this script. Never touches data\\.\r\n\
param(\r\n\
    [string]$AppDir = \"\",\r\n\
    [string]$TargetExe = \"\",\r\n\
    [int]$WaitPid = 0,\r\n\
    [switch]$NoLaunch\r\n\
)\r\n\
$ErrorActionPreference = \"Stop\"\r\n\
$ProgressPreference = \"SilentlyContinue\"\r\n\
\r\n\
function Normalize-WinPath([string]$Value) {{\r\n\
    if ([string]::IsNullOrWhiteSpace($Value)) {{ return $Value }}\r\n\
    if ($Value.StartsWith(\"\\\\?\\UNC\\\")) {{ return \"\\\\\" + $Value.Substring(8) }}\r\n\
    if ($Value.StartsWith(\"\\\\?\\\")) {{ return $Value.Substring(4) }}\r\n\
    return $Value\r\n\
}}\r\n\
\r\n\
$ScriptDir = Normalize-WinPath $PSScriptRoot\r\n\
$AppDir = Normalize-WinPath $AppDir\r\n\
$TargetExe = Normalize-WinPath $TargetExe\r\n\
$LogFile = [System.IO.Path]::Combine($ScriptDir, \"apply-update.log\")\r\n\
\r\n\
function Write-UpdateLog([string]$Message) {{\r\n\
    try {{\r\n\
        $stamp = (Get-Date).ToString(\"o\")\r\n\
        Add-Content -LiteralPath $LogFile -Value \"[$stamp] $Message\" -Encoding UTF8\r\n\
    }} catch {{}}\r\n\
}}\r\n\
\r\n\
function Invoke-WithRetry([scriptblock]$Action, [int]$MaxAttempts = 20, [int]$DelayMs = 500) {{\r\n\
    for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {{\r\n\
        try {{\r\n\
            & $Action\r\n\
            return\r\n\
        }} catch {{\r\n\
            if ($attempt -ge $MaxAttempts) {{ throw }}\r\n\
            Start-Sleep -Milliseconds $DelayMs\r\n\
        }}\r\n\
    }}\r\n\
}}\r\n\
\r\n\
Write-UpdateLog \"Starting Windows update helper (WaitPid=$WaitPid, TargetExe=$TargetExe, AppDir=$AppDir)\"\r\n\
\r\n\
if ($WaitPid -gt 0) {{\r\n\
    Write-UpdateLog \"Waiting for PID $WaitPid to exit...\"\r\n\
    for ($i = 0; $i -lt 60; $i++) {{\r\n\
        if (-not (Get-Process -Id $WaitPid -ErrorAction SilentlyContinue)) {{ break }}\r\n\
        Start-Sleep -Milliseconds 500\r\n\
    }}\r\n\
    Start-Sleep -Milliseconds 300\r\n\
}}\r\n\
\r\n\
if ([string]::IsNullOrWhiteSpace($TargetExe)) {{\r\n\
    if ([string]::IsNullOrWhiteSpace($AppDir)) {{\r\n\
        throw \"Either -TargetExe or -AppDir must be provided.\"\r\n\
    }}\r\n\
    $TargetExe = [System.IO.Path]::Combine($AppDir, \"MyScheduleApp.exe\")\r\n\
}} else {{\r\n\
    if ([string]::IsNullOrWhiteSpace($AppDir)) {{\r\n\
        $AppDir = [System.IO.Path]::GetDirectoryName($TargetExe)\r\n\
    }}\r\n\
}}\r\n\
\r\n\
$NewVersion = '{escaped_version}'\r\n\
$TargetLeaf = [System.IO.Path]::GetFileName($TargetExe)\r\n\
$DestLeaf = $TargetLeaf\r\n\
if (-not [string]::IsNullOrWhiteSpace($NewVersion)) {{\r\n\
    $VersionRegex = [regex]'(^|[^0-9A-Za-z])([vV]?)\\d+\\.\\d+\\.\\d+(?:-(?:alpha|beta|rc|pre|dev)[0-9A-Za-z.]*)?(?=[._-]|$)'\r\n\
    $DestLeaf = $VersionRegex.Replace($TargetLeaf, ('${{1}}${{2}}' + $NewVersion), 1)\r\n\
}}\r\n\
$DestExe = [System.IO.Path]::Combine($AppDir, $DestLeaf)\r\n\
\r\n\
{prepare_new_exe}\r\n\
if (-not (Test-Path -LiteralPath $NewExe)) {{ throw \"Staged executable not found at $NewExe\" }}\r\n\
if ((Get-Item -LiteralPath $NewExe).Length -le 0) {{ throw \"Staged executable is empty at $NewExe\" }}\r\n\
\r\n\
$RollbackExe = \"$TargetExe.rollback_bak\"\r\n\
$StagingExe = \"$DestExe.updating_tmp\"\r\n\
\r\n\
if (Test-Path -LiteralPath $RollbackExe) {{\r\n\
    Invoke-WithRetry {{ Remove-Item -LiteralPath $RollbackExe -Force }}\r\n\
}}\r\n\
if (Test-Path -LiteralPath $StagingExe) {{\r\n\
    Remove-Item -LiteralPath $StagingExe -Force\r\n\
}}\r\n\
\r\n\
Invoke-WithRetry {{ Copy-Item -LiteralPath $NewExe -Destination $StagingExe -Force }}\r\n\
if ((Get-Item -LiteralPath $StagingExe).Length -le 0) {{ throw \"Copied staged executable is empty.\" }}\r\n\
\r\n\
if (Test-Path -LiteralPath $TargetExe) {{\r\n\
    Invoke-WithRetry {{ Move-Item -LiteralPath $TargetExe -Destination $RollbackExe -Force }}\r\n\
}}\r\n\
\r\n\
try {{\r\n\
    if (($DestExe -ne $TargetExe) -and (Test-Path -LiteralPath $DestExe)) {{\r\n\
        Invoke-WithRetry {{ Remove-Item -LiteralPath $DestExe -Force }}\r\n\
    }}\r\n\
    Invoke-WithRetry {{ Move-Item -LiteralPath $StagingExe -Destination $DestExe -Force }}\r\n\
    Unblock-File -LiteralPath $DestExe -ErrorAction SilentlyContinue\r\n\
    if (-not $NoLaunch) {{\r\n\
        Write-UpdateLog \"Launching updated executable: $DestExe\"\r\n\
        Start-Process -FilePath $DestExe -WorkingDirectory $AppDir\r\n\
    }}\r\n\
    Write-UpdateLog \"Update applied successfully to $DestExe\"\r\n\
}} catch {{\r\n\
    Write-UpdateLog \"Update failed: $($_.Exception.Message). Rolling back...\"\r\n\
    try {{ if (Test-Path -LiteralPath $StagingExe) {{ Remove-Item -LiteralPath $StagingExe -Force }} }} catch {{}}\r\n\
    if ($DestExe -ne $TargetExe) {{\r\n\
        try {{ if (Test-Path -LiteralPath $DestExe) {{ Remove-Item -LiteralPath $DestExe -Force }} }} catch {{}}\r\n\
    }}\r\n\
    if (Test-Path -LiteralPath $RollbackExe) {{\r\n\
        try {{ Invoke-WithRetry {{ Move-Item -LiteralPath $RollbackExe -Destination $TargetExe -Force }} 5 300 }} catch {{}}\r\n\
    }}\r\n\
    throw\r\n\
}}\r\n\
\r\n\
try {{\r\n\
    if ($ExtractDir -and (Test-Path -LiteralPath $ExtractDir)) {{\r\n\
        $NewReadme = [System.IO.Path]::Combine($ExtractDir, \"PORTABLE_README.txt\")\r\n\
        if (Test-Path -LiteralPath $NewReadme) {{\r\n\
            Copy-Item -LiteralPath $NewReadme -Destination ([System.IO.Path]::Combine($AppDir, \"PORTABLE_README.txt\")) -Force\r\n\
        }}\r\n\
        Remove-Item -LiteralPath $ExtractDir -Recurse -Force\r\n\
    }}\r\n\
}} catch {{}}\r\n\
\r\n\
try {{\r\n\
    if (Test-Path -LiteralPath $RollbackExe) {{\r\n\
        Invoke-WithRetry {{ Remove-Item -LiteralPath $RollbackExe -Force }} 10 300\r\n\
    }}\r\n\
}} catch {{}}\r\n"
    )
}

/// Launches the staged Windows `apply-update.ps1` script in a detached PowerShell process
/// targeting the currently running executable and passing the current PID so the script waits
/// for clean process exit before swapping the binary and relaunching.
pub fn launch_staged_update(apply_script_path: &Path) -> AppResult<()> {
    let script_path = normalize_windows_path(apply_script_path);
    if !script_path.is_file() {
        return Err(AppError::NotFound(
            "Staged Windows update script was not found.".into(),
        ));
    }

    let target_exe = super::storage::current_executable_path()
        .map(|p| normalize_windows_path(&p))
        .ok_or_else(|| {
            AppError::Internal("Unable to determine current Windows executable path.".into())
        })?;
    let app_dir = target_exe
        .parent()
        .map(normalize_windows_path)
        .ok_or_else(|| AppError::Internal("Unable to determine application directory.".into()))?;
    let pid = std::process::id().to_string();

    let mut command = std::process::Command::new(resolve_powershell_exe());
    command
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
        ])
        .arg(&script_path)
        .arg("-AppDir")
        .arg(&app_dir)
        .arg("-TargetExe")
        .arg(&target_exe)
        .arg("-WaitPid")
        .arg(&pid)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());

    #[cfg(windows)]
    {
        command.creation_flags(CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW);
    }

    command.spawn().map_err(|err| {
        AppError::Internal(format!(
            "Failed to launch Windows update helper script: {err}"
        ))
    })?;

    Ok(())
}
