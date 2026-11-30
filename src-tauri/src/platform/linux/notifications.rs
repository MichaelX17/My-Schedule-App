use std::process::Command;

use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::notifications::NotificationDeliveryOutcome;

/// Delivers a desktop notification on Linux.
///
/// Primary path: `tauri-plugin-notification` (D-Bus `org.freedesktop.Notifications`).
/// Fallback path: `notify-send` CLI (commonly available via `libnotify-bin`) if D-Bus
/// via the bundled plugin fails (e.g., inside certain AppImage environments).
pub fn send_notification(
    app_handle: &AppHandle,
    title: &str,
    body: &str,
) -> NotificationDeliveryOutcome {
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
                "Linux D-Bus notification via tauri-plugin-notification failed; trying notify-send fallback"
            );

            match try_notify_send_fallback(title, body) {
                Ok(()) => NotificationDeliveryOutcome::Delivered,
                Err(fallback_err) => {
                    tracing::warn!(
                        error = %fallback_err,
                        "Linux notify-send fallback also failed; retaining in-app notification"
                    );
                    NotificationDeliveryOutcome::Failed(
                        "Linux desktop notification could not be delivered (ensure a notification daemon such as dunst/mako/GNOME/KDE is active)."
                            .into(),
                    )
                }
            }
        }
    }
}

fn try_notify_send_fallback(title: &str, body: &str) -> Result<(), String> {
    let status = Command::new("notify-send")
        .arg("--app-name=My Schedule App")
        .arg("--urgency=normal")
        .arg("--")
        .arg(title)
        .arg(body)
        .status()
        .map_err(|err| format!("notify-send could not be executed: {err}"))?;

    if status.success() {
        Ok(())
    } else {
        Err(format!("notify-send exited with status {status}"))
    }
}
