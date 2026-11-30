use std::path::Path;

use crate::errors::{AppError, AppResult};

pub const APPLY_SCRIPT_FILENAME: &str = "apply-update.ps1";

/// Generates the Windows portable apply/rollback PowerShell helper script (supports both `.exe` and `.zip`).
///
/// Supports either `-TargetExe` (exact running executable path) or `-AppDir` (defaults to
/// `MyScheduleApp.exe` inside `-AppDir`), and never touches the adjacent `data\` folder.
pub fn build_apply_script(artifact_filename: &str) -> String {
    let is_zip = artifact_filename.to_ascii_lowercase().ends_with(".zip");
    let prepare_new_exe = if is_zip {
        format!(
            r#"$ExtractDir = Join-Path $PSScriptRoot "extracted"
if (Test-Path $ExtractDir) {{ Remove-Item -Recurse -Force $ExtractDir }}
Expand-Archive -Path (Join-Path $PSScriptRoot "{artifact_filename}") -DestinationPath $ExtractDir -Force
$NewExe = Join-Path $ExtractDir "MyScheduleApp.exe"
if (-not (Test-Path $NewExe)) {{
    $DetectedExe = Get-ChildItem -Path $ExtractDir -Filter "*.exe" -Recurse | Select-Object -First 1
    if ($DetectedExe) {{ $NewExe = $DetectedExe.FullName }}
}}"#
        )
    } else {
        format!(r#"$NewExe = Join-Path $PSScriptRoot "{artifact_filename}""#)
    };

    format!(
        r#"# My Schedule App — Windows Portable Update Apply & Rollback Helper
# Close My Schedule App before running this script. Never touches data\.
param(
    [string]$AppDir = "",
    [string]$TargetExe = "",
    [int]$WaitPid = 0
)
$ErrorActionPreference = "Stop"
if ($WaitPid -gt 0) {{
    try {{ Wait-Process -Id $WaitPid -Timeout 30 -ErrorAction SilentlyContinue }} catch {{}}
}}
if ([string]::IsNullOrWhiteSpace($TargetExe)) {{
    if ([string]::IsNullOrWhiteSpace($AppDir)) {{
        throw "Either -TargetExe or -AppDir must be provided."
    }}
    $TargetExe = Join-Path $AppDir "MyScheduleApp.exe"
}} else {{
    if ([string]::IsNullOrWhiteSpace($AppDir)) {{
        $AppDir = Split-Path -Parent $TargetExe
    }}
}}
{prepare_new_exe}
if (-not (Test-Path $NewExe)) {{ throw "Staged executable not found at $NewExe" }}
$RollbackExe = "$TargetExe.rollback_bak"
if (Test-Path $RollbackExe) {{ Remove-Item -Force $RollbackExe }}
if (Test-Path $TargetExe) {{ Move-Item -Path $TargetExe -Destination $RollbackExe -Force }}
try {{
    Copy-Item -Path $NewExe -Destination $TargetExe -Force
    Start-Process -FilePath $TargetExe -WorkingDirectory $AppDir
    if (Test-Path $RollbackExe) {{ Remove-Item -Force $RollbackExe }}
}} catch {{
    if (Test-Path $RollbackExe) {{ Move-Item -Path $RollbackExe -Destination $TargetExe -Force }}
    throw
}}
"#
    )
}

/// Launches the staged Windows `apply-update.ps1` script in a detached PowerShell process
/// targeting the currently running executable and passing the current PID so the script waits
/// for clean process exit before swapping the binary and relaunching.
pub fn launch_staged_update(apply_script_path: &Path) -> AppResult<()> {
    if !apply_script_path.is_file() {
        return Err(AppError::NotFound(
            "Staged Windows update script was not found.".into(),
        ));
    }

    let target_exe = super::storage::current_executable_path().ok_or_else(|| {
        AppError::Internal("Unable to determine current Windows executable path.".into())
    })?;
    let app_dir = target_exe
        .parent()
        .ok_or_else(|| AppError::Internal("Unable to determine application directory.".into()))?;
    let pid = std::process::id().to_string();

    std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
        ])
        .arg(apply_script_path)
        .arg("-AppDir")
        .arg(app_dir)
        .arg("-TargetExe")
        .arg(&target_exe)
        .arg("-WaitPid")
        .arg(&pid)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|err| {
            AppError::Internal(format!(
                "Failed to launch Windows update helper script: {err}"
            ))
        })?;

    Ok(())
}
