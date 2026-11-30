use std::path::Path;

use crate::errors::{AppError, AppResult};

pub const APPLY_SCRIPT_FILENAME: &str = "apply-update.sh";

/// Generates the Linux AppImage apply/rollback shell helper script (`apply-update.sh`).
pub fn build_apply_script(artifact_filename: &str) -> String {
    format!(
        r#"#!/usr/bin/env bash
# My Schedule App — Linux AppImage Update Apply & Rollback Helper
# Usage: ./apply-update.sh /path/to/MyScheduleApp.AppImage [wait_pid]
# Never touches the adjacent data/ directory.
set -euo pipefail

TARGET_APPIMAGE="${{1:-${{APPIMAGE:-}}}}"
WAIT_PID="${{2:-0}}"

if [[ -z "$TARGET_APPIMAGE" ]]; then
  echo "Usage: $0 /path/to/MyScheduleApp.AppImage [wait_pid]" >&2
  exit 1
fi

if [[ "$WAIT_PID" -gt 0 ]]; then
  for _ in $(seq 1 30); do
    kill -0 "$WAIT_PID" 2>/dev/null || break
    sleep 1
  done
fi

SCRIPT_DIR="$(cd "$(dirname "${{BASH_SOURCE[0]}}")" && pwd)"
NEW_APPIMAGE="$SCRIPT_DIR/{artifact_filename}"
ROLLBACK_APPIMAGE="${{TARGET_APPIMAGE}}.rollback_bak"

if [[ ! -f "$NEW_APPIMAGE" ]]; then
  echo "Staged AppImage not found at $NEW_APPIMAGE" >&2
  exit 1
fi

rm -f "$ROLLBACK_APPIMAGE"
if [[ -f "$TARGET_APPIMAGE" ]]; then
  mv -f "$TARGET_APPIMAGE" "$ROLLBACK_APPIMAGE"
fi

if cp -f "$NEW_APPIMAGE" "$TARGET_APPIMAGE" && chmod +x "$TARGET_APPIMAGE"; then
  nohup "$TARGET_APPIMAGE" >/dev/null 2>&1 &
  rm -f "$ROLLBACK_APPIMAGE"
else
  if [[ -f "$ROLLBACK_APPIMAGE" ]]; then
    mv -f "$ROLLBACK_APPIMAGE" "$TARGET_APPIMAGE"
  fi
  echo "Update failed; restored previous AppImage." >&2
  exit 1
fi
"#
    )
}

/// Applies Unix executable permissions (`0o755`) to the staged Linux apply script and AppImage.
pub fn mark_staged_files_executable(apply_script_path: &Path, artifact_path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(apply_script_path, std::fs::Permissions::from_mode(0o755));
        let _ = std::fs::set_permissions(artifact_path, std::fs::Permissions::from_mode(0o755));
    }
    #[cfg(not(unix))]
    {
        let _ = (apply_script_path, artifact_path);
    }
}

/// Launches the staged Linux `apply-update.sh` script in a detached process targeting the
/// currently running `.AppImage` and passing the current PID so the script waits for clean exit.
pub fn launch_staged_update(apply_script_path: &Path) -> AppResult<()> {
    let target_appimage = super::storage::current_appimage_path().ok_or_else(|| {
        AppError::Validation(format!(
            "Automatic in-place update on Linux requires running from a packaged .AppImage bundle. Your update is staged; run {} manually with your target .AppImage path.",
            apply_script_path.display()
        ))
    })?;

    if !apply_script_path.is_file() {
        return Err(AppError::NotFound(
            "Staged Linux update script was not found.".into(),
        ));
    }

    let pid = std::process::id().to_string();
    std::process::Command::new("bash")
        .arg(apply_script_path)
        .arg(&target_appimage)
        .arg(&pid)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|err| {
            AppError::Internal(format!(
                "Failed to launch Linux update helper script: {err}"
            ))
        })?;

    Ok(())
}
