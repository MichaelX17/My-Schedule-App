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

/// Returns `(script_filename, script_contents)` for the requested `platform_key`,
/// delegating to `platform::windows::updater` or `platform::linux::updater`.
pub fn build_update_apply_script(
    platform_key: &str,
    artifact_filename: &str,
) -> (&'static str, String) {
    if platform_key.starts_with("windows-") {
        (
            windows::updater::APPLY_SCRIPT_FILENAME,
            windows::updater::build_apply_script(artifact_filename),
        )
    } else {
        (
            linux::updater::APPLY_SCRIPT_FILENAME,
            linux::updater::build_apply_script(artifact_filename),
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
