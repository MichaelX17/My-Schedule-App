use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::notifications::NotificationDeliveryOutcome;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const NOTIFICATION_ICON_BYTES: &[u8] =
    include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/icons/128x128.png"));
const NOTIFICATION_ICON_FILENAME: &str = "notification-icon.png";

static AUMID_REGISTERED: AtomicBool = AtomicBool::new(false);

/// Builds the per-user Windows registry key path for registering an unpackaged/portable
/// Win32 AppUserModelID (`HKCU\Software\Classes\AppUserModelId\<identifier>`).
pub fn aumid_registry_key(app_id: &str) -> String {
    format!(r"HKCU\Software\Classes\AppUserModelId\{app_id}")
}

fn resolve_system_binary(relative: &[&str], fallback: &str) -> PathBuf {
    if let Ok(system_root) = std::env::var("SystemRoot") {
        let mut candidate = PathBuf::from(system_root);
        for segment in relative {
            candidate.push(segment);
        }
        if candidate.is_file() {
            return candidate;
        }
    }
    PathBuf::from(fallback)
}

fn run_reg_add(key: &str, value_name: &str, value_type: &str, data: &str) -> Result<(), String> {
    let reg_exe = resolve_system_binary(&["System32", "reg.exe"], "reg.exe");
    let mut cmd = Command::new(reg_exe);
    cmd.args([
        "add",
        key,
        "/v",
        value_name,
        "/t",
        value_type,
        "/d",
        data,
        "/f",
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());

    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let status = cmd
        .status()
        .map_err(|err| format!("Failed to execute reg.exe: {err}"))?;

    if status.success() {
        Ok(())
    } else {
        Err(format!("reg.exe exited with status {status}"))
    }
}

fn write_notification_icon(icon_dir: &Path) -> Option<PathBuf> {
    if !icon_dir.is_dir() {
        return None;
    }
    let icon_path = super::updater::normalize_windows_path(&icon_dir.join(NOTIFICATION_ICON_FILENAME));
    let needs_write = match fs::metadata(&icon_path) {
        Ok(meta) => meta.len() != NOTIFICATION_ICON_BYTES.len() as u64,
        Err(_) => true,
    };
    if needs_write {
        if let Err(err) = fs::write(&icon_path, NOTIFICATION_ICON_BYTES) {
            tracing::warn!(error = %err, "Failed to write Windows notification icon");
            return None;
        }
    }
    Some(icon_path)
}

/// Ensures the portable app's AppUserModelID is registered under `HKCU` so Windows 10/11
/// delivers WinRT Toast notifications (and exposes the app in Windows Settings -> Notifications)
/// even when launched from an extracted portable `.zip` without an NSIS/MSI installer.
pub fn ensure_aumid_registered(app_handle: &AppHandle, icon_dir: Option<&Path>) {
    if AUMID_REGISTERED.load(Ordering::Relaxed) && icon_dir.is_none() {
        return;
    }

    let app_id = app_handle.config().identifier.trim();
    if app_id.is_empty() {
        return;
    }
    let display_name = app_handle
        .config()
        .product_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("My Schedule App");

    let key = aumid_registry_key(app_id);

    if let Err(err) = run_reg_add(&key, "DisplayName", "REG_SZ", display_name) {
        tracing::warn!(error = %err, app_id = %app_id, "Failed to register Windows AppUserModelID DisplayName");
        return;
    }

    if let Err(err) = run_reg_add(&key, "ShowInSettings", "REG_DWORD", "1") {
        tracing::warn!(error = %err, app_id = %app_id, "Failed to set Windows AppUserModelID ShowInSettings");
    }

    if let Some(dir) = icon_dir {
        if let Some(icon_path) = write_notification_icon(dir) {
            let icon_uri = icon_path.to_string_lossy();
            if let Err(err) = run_reg_add(&key, "IconUri", "REG_SZ", &icon_uri) {
                tracing::warn!(error = %err, "Failed to set Windows AppUserModelID IconUri");
            }
            let _ = run_reg_add(&key, "IconBackgroundColor", "REG_SZ", "0");
        }
    }

    AUMID_REGISTERED.store(true, Ordering::Relaxed);
    tracing::info!(app_id = %app_id, "Registered Windows AppUserModelID for desktop notifications");
}

fn try_powershell_toast_fallback(app_id: &str, title: &str, body: &str) -> Result<(), String> {
    let ps_exe = resolve_system_binary(
        &["System32", "WindowsPowerShell", "v1.0", "powershell.exe"],
        "powershell.exe",
    );
    let script = concat!(
        "$ErrorActionPreference = 'Stop'; ",
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; ",
        "[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null; ",
        "$xml = New-Object Windows.Data.Xml.Dom.XmlDocument; ",
        "$t = [System.Security.SecurityElement]::Escape($env:MSA_NOTIFY_TITLE); ",
        "$b = [System.Security.SecurityElement]::Escape($env:MSA_NOTIFY_BODY); ",
        "$xml.LoadXml('<toast><visual><binding template=''ToastGeneric''><text>' + $t + '</text><text>' + $b + '</text></binding></visual></toast>'); ",
        "$toast = [Windows.UI.Notifications.ToastNotification]::new($xml); ",
        "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:MSA_NOTIFY_AUMID).Show($toast)"
    );

    let mut cmd = Command::new(ps_exe);
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-Command",
        script,
    ])
    .env("MSA_NOTIFY_AUMID", app_id)
    .env("MSA_NOTIFY_TITLE", title)
    .env("MSA_NOTIFY_BODY", body)
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());

    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let status = cmd
        .status()
        .map_err(|err| format!("PowerShell toast fallback could not be executed: {err}"))?;

    if status.success() {
        Ok(())
    } else {
        Err(format!(
            "PowerShell toast fallback exited with status {status}"
        ))
    }
}

/// Delivers a desktop toast notification on Windows via `tauri-plugin-notification`
/// (WinRT ToastNotification API using the registered app identifier `com.myscheduleapp.app`),
/// with automatic per-user AUMID registration for portable builds and a WinRT PowerShell fallback.
pub fn send_notification(
    app_handle: &AppHandle,
    title: &str,
    body: &str,
) -> NotificationDeliveryOutcome {
    ensure_aumid_registered(app_handle, None);

    match app_handle
        .notification()
        .builder()
        .title(title)
        .body(body)
        .show()
    {
        Ok(()) => NotificationDeliveryOutcome::Delivered,
        Err(primary_err) => {
            tracing::warn!(
                error = %primary_err,
                "Windows toast notification via tauri-plugin-notification failed; trying WinRT PowerShell fallback"
            );

            let app_id = app_handle.config().identifier.trim();
            match try_powershell_toast_fallback(app_id, title, body) {
                Ok(()) => NotificationDeliveryOutcome::Delivered,
                Err(fallback_err) => {
                    tracing::warn!(
                        error = %fallback_err,
                        "Windows PowerShell toast fallback also failed; retaining in-app notification"
                    );
                    NotificationDeliveryOutcome::Failed(
                        "Windows notification could not be delivered (check Windows Settings -> System -> Notifications and Focus Assist)."
                            .into(),
                    )
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::aumid_registry_key;

    #[test]
    fn builds_per_user_aumid_registry_key() {
        assert_eq!(
            aumid_registry_key("com.myscheduleapp.app"),
            r"HKCU\Software\Classes\AppUserModelId\com.myscheduleapp.app"
        );
    }
}
