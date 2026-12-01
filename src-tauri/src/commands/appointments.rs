use chrono::Utc;
use tauri::{AppHandle, Emitter, State};

use crate::errors::AppResult;
use crate::models::appointment::{
    AppointmentDetail, AppointmentMutationResult, CheckOverlapsInput, CreateAppointmentInput,
    ListAppointmentsParams, OverlapWarning, RescheduleAppointmentInput, UpdateAppointmentInput,
};
use crate::notifications::TauriNotificationSender;
use crate::scheduler;
use crate::services::appointment_service;
use crate::AppState;

async fn trigger_immediate_reminder_check(app: &AppHandle, state: &State<'_, AppState>) {
    if let Ok(pool) = state.db.require_pool() {
        let sender = TauriNotificationSender::new(app.clone());
        match scheduler::process_scheduler_tick(&pool, Utc::now(), &sender).await {
            Ok(summary) if summary.total_new_notifications() > 0 => {
                let _ = app.emit("reminders-updated", &summary);
            }
            Ok(_) => {}
            Err(err) => {
                tracing::warn!(
                    error = %err,
                    "Post-mutation reminder check failed"
                );
            }
        }
    }
}

#[tauri::command]
pub async fn list_appointments(
    state: State<'_, AppState>,
    params: Option<ListAppointmentsParams>,
) -> AppResult<Vec<AppointmentDetail>> {
    let pool = state.db.require_pool()?;
    appointment_service::list_appointments(&pool, params.unwrap_or_default()).await
}

#[tauri::command]
pub async fn get_appointment(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<AppointmentDetail> {
    let pool = state.db.require_pool()?;
    appointment_service::get_appointment(&pool, &id).await
}

#[tauri::command]
pub async fn check_appointment_overlaps(
    state: State<'_, AppState>,
    input: CheckOverlapsInput,
) -> AppResult<Vec<OverlapWarning>> {
    let pool = state.db.require_pool()?;
    appointment_service::check_overlaps(&pool, input).await
}

#[tauri::command]
pub async fn create_appointment(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CreateAppointmentInput,
) -> AppResult<AppointmentMutationResult> {
    let pool = state.db.require_pool()?;
    let result = appointment_service::create_appointment(&pool, input).await?;
    trigger_immediate_reminder_check(&app, &state).await;
    Ok(result)
}

#[tauri::command]
pub async fn update_appointment(
    app: AppHandle,
    state: State<'_, AppState>,
    input: UpdateAppointmentInput,
) -> AppResult<AppointmentMutationResult> {
    let pool = state.db.require_pool()?;
    let result = appointment_service::update_appointment(&pool, input).await?;
    trigger_immediate_reminder_check(&app, &state).await;
    Ok(result)
}

#[tauri::command]
pub async fn reschedule_appointment(
    app: AppHandle,
    state: State<'_, AppState>,
    input: RescheduleAppointmentInput,
) -> AppResult<AppointmentMutationResult> {
    let pool = state.db.require_pool()?;
    let result = appointment_service::reschedule_appointment(&pool, input).await?;
    trigger_immediate_reminder_check(&app, &state).await;
    Ok(result)
}

#[tauri::command]
pub async fn complete_appointment(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<AppointmentDetail> {
    let pool = state.db.require_pool()?;
    appointment_service::complete_appointment(&pool, &id).await
}

#[tauri::command]
pub async fn cancel_appointment(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<AppointmentDetail> {
    let pool = state.db.require_pool()?;
    appointment_service::cancel_appointment(&pool, &id).await
}

#[tauri::command]
pub async fn delete_appointment(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let pool = state.db.require_pool()?;
    appointment_service::delete_appointment(&pool, &id).await
}

#[tauri::command]
pub async fn reconcile_missed_appointments(
    state: State<'_, AppState>,
) -> AppResult<Vec<AppointmentDetail>> {
    let pool = state.db.require_pool()?;
    appointment_service::reconcile_missed_appointments(&pool, Utc::now()).await
}

#[tauri::command]
pub async fn list_unacknowledged_missed_appointments(
    state: State<'_, AppState>,
) -> AppResult<Vec<AppointmentDetail>> {
    let pool = state.db.require_pool()?;
    appointment_service::list_unacknowledged_missed_appointments(&pool).await
}

#[tauri::command]
pub async fn acknowledge_missed_appointments(
    state: State<'_, AppState>,
    appointment_ids: Option<Vec<String>>,
) -> AppResult<u64> {
    let pool = state.db.require_pool()?;
    appointment_service::acknowledge_missed_appointments(&pool, appointment_ids).await
}
