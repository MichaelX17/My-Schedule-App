use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::notifications::NotificationDeliveryOutcome;

/// Delivers a desktop toast notification on Windows via `tauri-plugin-notification`
/// (WinRT ToastNotification API using the app identifier `com.myscheduleapp.app`).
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
        Err(err) => {
            tracing::warn!(
                error = %err,
                "Windows toast notification delivery failed; retaining in-app notification"
            );
            NotificationDeliveryOutcome::Failed(
                "Windows notification could not be delivered (check Windows Settings -> System -> Notifications and Focus Assist)."
                    .into(),
            )
        }
    }
}
