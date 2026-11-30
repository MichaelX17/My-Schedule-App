use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::errors::AppResult;
use crate::models::reminder::{NotificationItem, ReminderRunSummary, ReminderSummary};
use crate::notifications::{
    NotificationDeliveryOutcome, NotificationSender, TauriNotificationSender,
};
use crate::services::reminder_service;
use crate::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct TestNotificationResult {
    pub delivered: bool,
    pub status: String,
    pub message: String,
}

#[tauri::command]
pub async fn list_notifications(
    state: State<'_, AppState>,
    include_dismissed: Option<bool>,
) -> AppResult<Vec<NotificationItem>> {
    let pool = state.db.require_pool()?;
    reminder_service::list_notifications(&pool, include_dismissed.unwrap_or(false)).await
}

#[tauri::command]
pub async fn get_unread_notification_count(state: State<'_, AppState>) -> AppResult<i64> {
    let pool = state.db.require_pool()?;
    reminder_service::get_unread_count(&pool).await
}

#[tauri::command]
pub async fn mark_notification_read(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<NotificationItem> {
    let pool = state.db.require_pool()?;
    reminder_service::mark_notification_read(&pool, &id).await
}

#[tauri::command]
pub async fn mark_all_notifications_read(state: State<'_, AppState>) -> AppResult<u64> {
    let pool = state.db.require_pool()?;
    reminder_service::mark_all_notifications_read(&pool).await
}

#[tauri::command]
pub async fn dismiss_notification(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<NotificationItem> {
    let pool = state.db.require_pool()?;
    reminder_service::dismiss_notification(&pool, &id).await
}

#[tauri::command]
pub async fn list_upcoming_reminders(
    state: State<'_, AppState>,
) -> AppResult<Vec<ReminderSummary>> {
    let pool = state.db.require_pool()?;
    reminder_service::list_upcoming_reminders(&pool).await
}

#[tauri::command]
pub async fn run_reminder_check_now(
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<ReminderRunSummary> {
    let pool = state.db.require_pool()?;
    let sender = TauriNotificationSender::new(app.clone());
    let summary = reminder_service::run_reminder_check_now(&pool, &sender).await?;
    if summary.total_new_notifications() > 0 {
        let _ = app.emit("reminders-updated", &summary);
    }
    Ok(summary)
}

#[tauri::command]
pub async fn send_test_notification(app: AppHandle) -> AppResult<TestNotificationResult> {
    let sender = TauriNotificationSender::new(app);
    let outcome = sender.send(
        "My Schedule App — Test Notification",
        "Desktop appointment notifications are working on this system.",
    );

    let (delivered, message) = match &outcome {
        NotificationDeliveryOutcome::Delivered => (
            true,
            "Test desktop notification sent successfully.".to_string(),
        ),
        NotificationDeliveryOutcome::Failed(err) => (false, err.clone()),
        NotificationDeliveryOutcome::Skipped(reason) => (false, reason.clone()),
    };

    Ok(TestNotificationResult {
        delivered,
        status: outcome.status_str().to_string(),
        message,
    })
}
