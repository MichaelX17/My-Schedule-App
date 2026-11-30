use tauri::AppHandle;

use crate::platform;

/// Outcome of attempting to deliver an OS-level desktop notification.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NotificationDeliveryOutcome {
    Delivered,
    Failed(String),
    Skipped(String),
}

impl NotificationDeliveryOutcome {
    pub fn status_str(&self) -> &'static str {
        match self {
            Self::Delivered => "delivered",
            Self::Failed(_) => "failed",
            Self::Skipped(_) => "skipped",
        }
    }

    pub fn error_message(&self) -> Option<&str> {
        match self {
            Self::Delivered => None,
            Self::Failed(msg) | Self::Skipped(msg) => Some(msg.as_str()),
        }
    }
}

/// Abstraction over OS notification delivery so the scheduler can be tested
/// deterministically without requiring a live desktop notification daemon.
pub trait NotificationSender: Send + Sync {
    fn send(&self, title: &str, body: &str) -> NotificationDeliveryOutcome;
}

/// Production desktop notification sender that delegates to the active OS platform module
/// (`platform::windows::notifications` on Windows, `platform::linux::notifications` on Linux).
pub struct TauriNotificationSender {
    app_handle: AppHandle,
}

impl TauriNotificationSender {
    pub fn new(app_handle: AppHandle) -> Self {
        Self { app_handle }
    }
}

impl NotificationSender for TauriNotificationSender {
    fn send(&self, title: &str, body: &str) -> NotificationDeliveryOutcome {
        platform::send_os_notification(&self.app_handle, title, body)
    }
}

/// No-op notification sender used in automated tests or headless contexts.
#[derive(Debug, Default)]
pub struct NoopNotificationSender;

impl NotificationSender for NoopNotificationSender {
    fn send(&self, _title: &str, _body: &str) -> NotificationDeliveryOutcome {
        NotificationDeliveryOutcome::Skipped(
            "System notifications are disabled in headless/test mode.".into(),
        )
    }
}
