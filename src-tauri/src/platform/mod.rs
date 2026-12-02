pub mod linux;
pub mod storage;
pub mod windows;

use std::path::{Path, PathBuf};

use tauri::AppHandle;

use crate::errors::AppResult;
use crate::notifications::NotificationDeliveryOutcome;

pub use storage::{
    resolve_runtime_storage, resolve_storage_paths, resolve_storage_paths_with_temp_guard,
    safe_join_child, AppPaths, ResolvedStorage, StorageMode,
};

/// Resolves the runtime executable directory using the active OS module.
pub fn runtime_executable_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        windows::storage::executable_dir()
    }
    #[cfg(target_os = "linux")]
    {
        linux::storage::executable_dir()
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        std::env::current_exe()
            .ok()
            .and_then(|path| path.parent().map(Path::to_path_buf))
    }
}

/// Initializes OS-specific desktop notification prerequisites on app startup.
/// On Windows portable builds, registers the per-user AppUserModelID (`HKCU`) and icon
/// so Windows 10/11 delivers WinRT toast notifications without requiring an installer.
pub fn initialize_os_notifications(app_handle: &AppHandle, data_dir: &Path) {
    #[cfg(target_os = "windows")]
    {
        windows::notifications::ensure_aumid_registered(app_handle, Some(data_dir));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app_handle, data_dir);
    }
}

/// Dispatches desktop notification delivery to the active OS module.
pub fn send_os_notification(
    app_handle: &AppHandle,
    title: &str,
    body: &str,
) -> NotificationDeliveryOutcome {
    #[cfg(target_os = "windows")]
    {
        windows::notifications::send_notification(app_handle, title, body)
    }
    #[cfg(target_os = "linux")]
    {
        linux::notifications::send_notification(app_handle, title, body)
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        use tauri_plugin_notification::NotificationExt;
        match app_handle
            .notification()
            .builder()
            .title(title)
            .body(body)
            .show()
        {
            Ok(()) => NotificationDeliveryOutcome::Delivered,
            Err(err) => {
                tracing::warn!(error = %err, "OS notification delivery failed");
                NotificationDeliveryOutcome::Failed(
                    "System notification could not be delivered.".into(),
                )
            }
        }
    }
}

/// Normalizes an explicit version string or extracts a SemVer token from an artifact filename
/// (e.g. `"MyScheduleApp-v0.1.1-linux-x86_64.AppImage"` -> `Some("0.1.1")`).
pub fn resolve_target_version(
    artifact_filename: &str,
    explicit_version: Option<&str>,
) -> Option<String> {
    if let Some(version) = explicit_version {
        let trimmed = version.trim().trim_start_matches(['v', 'V']);
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }

    let bytes = artifact_filename.as_bytes();
    for i in 0..bytes.len() {
        if !bytes[i].is_ascii_digit() {
            continue;
        }
        let valid_boundary = if i == 0 {
            true
        } else {
            let prev = bytes[i - 1];
            if !prev.is_ascii_alphanumeric() {
                true
            } else if prev == b'v' || prev == b'V' {
                i == 1 || !bytes[i - 2].is_ascii_alphanumeric()
            } else {
                false
            }
        };
        if !valid_boundary {
            continue;
        }

        let mut idx = i;
        let mut dot_count = 0;
        let mut seg_len = 0;
        while idx < bytes.len() {
            let b = bytes[idx];
            if b.is_ascii_digit() {
                seg_len += 1;
                idx += 1;
            } else if b == b'.' && dot_count < 2 && seg_len > 0 {
                dot_count += 1;
                seg_len = 0;
                idx += 1;
            } else {
                break;
            }
        }
        if dot_count == 2 && seg_len > 0 {
            let end_boundary = idx == bytes.len() || matches!(bytes[idx], b'.' | b'-' | b'_');
            if end_boundary {
                return Some(artifact_filename[i..idx].to_string());
            }
        }
    }

    None
}

/// Returns `(script_filename, script_contents)` for the requested `platform_key`,
/// delegating to `platform::windows::updater` or `platform::linux::updater`.
pub fn build_update_apply_script(
    platform_key: &str,
    artifact_filename: &str,
) -> (&'static str, String) {
    build_update_apply_script_with_version(platform_key, artifact_filename, None)
}

/// Returns `(script_filename, script_contents)` for the requested `platform_key` and explicit
/// target release version, delegating to `platform::windows::updater` or `platform::linux::updater`.
pub fn build_update_apply_script_with_version(
    platform_key: &str,
    artifact_filename: &str,
    target_version: Option<&str>,
) -> (&'static str, String) {
    if platform_key.starts_with("windows-") {
        (
            windows::updater::APPLY_SCRIPT_FILENAME,
            windows::updater::build_apply_script_with_version(artifact_filename, target_version),
        )
    } else {
        (
            linux::updater::APPLY_SCRIPT_FILENAME,
            linux::updater::build_apply_script_with_version(artifact_filename, target_version),
        )
    }
}

/// Finalizes OS-specific permissions on staged update files.
pub fn finalize_staged_update_permissions(
    platform_key: &str,
    apply_script_path: &Path,
    artifact_path: &Path,
) {
    if !platform_key.starts_with("windows-") {
        linux::updater::mark_staged_files_executable(apply_script_path, artifact_path);
    }
}

/// Launches the staged update helper script using the active OS module.
pub fn launch_staged_update(apply_script_path: &Path) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        windows::updater::launch_staged_update(apply_script_path)
    }
    #[cfg(target_os = "linux")]
    {
        linux::updater::launch_staged_update(apply_script_path)
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = apply_script_path;
        Err(crate::errors::AppError::Validation(
            "Automatic update launch is supported on Windows and Linux.".into(),
        ))
    }
}
