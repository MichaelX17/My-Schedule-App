use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt;

use crate::errors::{AppError, AppResult};
use crate::models::settings::{AppSettings, UpdateAppSettingsInput};
use crate::services::settings_service;
use crate::AppState;

#[tauri::command]
pub async fn get_app_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    let pool = state.db.require_pool()?;
    settings_service::get_settings(&pool).await
}

#[tauri::command]
pub async fn update_app_settings(
    state: State<'_, AppState>,
    input: UpdateAppSettingsInput,
) -> AppResult<AppSettings> {
    let pool = state.db.require_pool()?;
    settings_service::update_settings(
        &pool,
        Some(&state.storage.paths.automatic_backups_dir),
        input,
    )
    .await
}

/// Returns whether OS-level start-on-login is currently enabled for My Schedule App.
#[tauri::command]
pub async fn get_autostart_enabled(app: AppHandle) -> AppResult<bool> {
    app.autolaunch().is_enabled().map_err(|err| {
        tracing::warn!(error = %err, "Failed to query OS autostart state");
        AppError::Platform(format!("Failed to check autostart status: {err}"))
    })
}

/// Enables or disables OS-level start-on-login for My Schedule App.
#[tauri::command]
pub async fn set_autostart_enabled(app: AppHandle, enabled: bool) -> AppResult<bool> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|err| {
            tracing::error!(error = %err, "Failed to enable OS autostart");
            AppError::Platform(format!("Failed to enable autostart: {err}"))
        })?;
    } else {
        manager.disable().map_err(|err| {
            tracing::error!(error = %err, "Failed to disable OS autostart");
            AppError::Platform(format!("Failed to disable autostart: {err}"))
        })?;
    }

    let current = manager.is_enabled().map_err(|err| {
        tracing::warn!(error = %err, "Failed to verify OS autostart state after update");
        AppError::Platform(format!("Failed to verify autostart status: {err}"))
    })?;
    tracing::info!(enabled = current, "Updated OS autostart preference");
    Ok(current)
}
