use std::path::Path;

use crate::errors::{AppError, AppResult};

pub const APPLY_SCRIPT_FILENAME: &str = "apply-update.sh";

fn escape_sh_single_quoted(value: &str) -> String {
    value.replace('\'', "'\\''")
}

/// Generates the Linux AppImage apply/rollback shell helper script (`apply-update.sh`).
pub fn build_apply_script(artifact_filename: &str) -> String {
    let target_version = crate::platform::resolve_target_version(artifact_filename, None);
    build_apply_script_with_version(artifact_filename, target_version.as_deref())
}

/// Generates the Linux AppImage apply/rollback shell helper script (`apply-update.sh`)
/// with an explicit target version so versioned filenames such as
/// `MyScheduleApp-v0.1.0-linux-x86_64.AppImage` are atomically renamed to
/// `MyScheduleApp-v0.1.1-linux-x86_64.AppImage` (while keeping unversioned names intact).
pub fn build_apply_script_with_version(
    artifact_filename: &str,
    target_version: Option<&str>,
) -> String {
    let escaped_artifact = escape_sh_single_quoted(artifact_filename);
    let normalized_version =
        crate::platform::resolve_target_version(artifact_filename, target_version)
            .unwrap_or_default();
    let escaped_version = escape_sh_single_quoted(&normalized_version);

    format!(
        r#"#!/usr/bin/env bash
# My Schedule App - Linux AppImage Update Apply & Rollback Helper
# Usage: ./apply-update.sh /path/to/MyScheduleApp.AppImage [wait_pid]
# Never touches the adjacent data/ directory.
set -euo pipefail

TARGET_APPIMAGE="${{1:-${{APPIMAGE:-}}}}"
WAIT_PID="${{2:-0}}"
NEW_VERSION='{escaped_version}'
NO_LAUNCH="${{MY_SCHEDULE_UPDATE_NO_LAUNCH:-0}}"

if [[ -z "$TARGET_APPIMAGE" ]]; then
  echo "Usage: $0 /path/to/MyScheduleApp.AppImage [wait_pid]" >&2
  exit 1
fi

if [[ "$WAIT_PID" -gt 0 ]]; then
  for _ in $(seq 1 60); do
    kill -0 "$WAIT_PID" 2>/dev/null || break
    sleep 0.5
  done
fi

SCRIPT_DIR="$(cd "$(dirname "${{BASH_SOURCE[0]}}")" && pwd)"
NEW_APPIMAGE="$SCRIPT_DIR/{escaped_artifact}"

if [[ ! -f "$NEW_APPIMAGE" || ! -s "$NEW_APPIMAGE" ]]; then
  echo "Staged AppImage not found or empty at $NEW_APPIMAGE" >&2
  exit 1
fi

TARGET_DIR="$(cd "$(dirname "$TARGET_APPIMAGE")" && pwd)"
TARGET_BASENAME="$(basename "$TARGET_APPIMAGE")"
TARGET_APPIMAGE="${{TARGET_DIR}}/${{TARGET_BASENAME}}"

DEST_BASENAME="$TARGET_BASENAME"
VERSION_RE='^(.*[^0-9A-Za-z]|)([vV]?)[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc|pre|dev)[0-9A-Za-z.]*)?([._-].*|$)'
if [[ -n "$NEW_VERSION" && "$TARGET_BASENAME" =~ $VERSION_RE ]]; then
  DEST_BASENAME="${{BASH_REMATCH[1]}}${{BASH_REMATCH[2]}}${{NEW_VERSION}}${{BASH_REMATCH[5]}}"
fi

DEST_APPIMAGE="${{TARGET_DIR}}/${{DEST_BASENAME}}"
STAGING_APPIMAGE="${{DEST_APPIMAGE}}.updating_tmp"
ROLLBACK_APPIMAGE="${{TARGET_APPIMAGE}}.rollback_bak"

rm -f "$ROLLBACK_APPIMAGE" "$STAGING_APPIMAGE"

if ! cp -f "$NEW_APPIMAGE" "$STAGING_APPIMAGE" || ! chmod +x "$STAGING_APPIMAGE" || [[ ! -s "$STAGING_APPIMAGE" ]]; then
  rm -f "$STAGING_APPIMAGE" || true
  echo "Failed to stage new AppImage." >&2
  exit 1
fi

if [[ -f "$TARGET_APPIMAGE" ]]; then
  mv -f "$TARGET_APPIMAGE" "$ROLLBACK_APPIMAGE"
fi

if mv -f "$STAGING_APPIMAGE" "$DEST_APPIMAGE"; then
  if [[ "$NO_LAUNCH" != "1" ]]; then
    (
      unset APPIMAGE APPDIR ARGV0 OWD
      nohup "$DEST_APPIMAGE" </dev/null >/dev/null 2>&1 &
    )
  fi
  rm -f "$ROLLBACK_APPIMAGE" || true
else
  rm -f "$STAGING_APPIMAGE" || true
  if [[ "$DEST_APPIMAGE" != "$TARGET_APPIMAGE" ]]; then
    rm -f "$DEST_APPIMAGE" || true
  fi
  if [[ -f "$ROLLBACK_APPIMAGE" ]]; then
    mv -f "$ROLLBACK_APPIMAGE" "$TARGET_APPIMAGE" || true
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
