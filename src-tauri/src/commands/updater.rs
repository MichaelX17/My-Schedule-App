use std::path::Path;

use tauri::{AppHandle, State};

use crate::errors::AppResult;
use crate::updater::{self, StagedUpdateResult, UpdateCheckResult, UpdaterInfo};
use crate::AppState;

#[tauri::command]
pub fn get_updater_info() -> UpdaterInfo {
    updater::get_updater_info()
}

#[tauri::command]
pub async fn check_for_updates() -> UpdateCheckResult {
    let platform = updater::current_platform_key();
    updater::check_for_updates(env!("CARGO_PKG_VERSION"), &platform, None).await
}

#[tauri::command]
pub async fn download_and_stage_update(
    state: State<'_, AppState>,
) -> AppResult<StagedUpdateResult> {
    let pool = state.db.require_pool()?;
    let platform = updater::current_platform_key();
    updater::download_and_stage_update(
        &pool,
        &state.storage.paths,
        env!("CARGO_PKG_VERSION"),
        &platform,
        None,
    )
    .await
}

#[tauri::command]
pub async fn apply_staged_update(
    app: AppHandle,
    state: State<'_, AppState>,
    apply_script_path: String,
) -> AppResult<()> {
    updater::apply_staged_update(&state.storage.paths, Path::new(&apply_script_path))?;
    // Close SQLite cleanly before terminating so WAL/handles are released prior to relaunch.
    state.db.close().await;
    app.exit(0);
    Ok(())
}
