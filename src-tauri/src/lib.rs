pub mod backup;
pub mod commands;
pub mod database;
pub mod errors;
pub mod export;
pub mod models;
pub mod notifications;
pub mod platform;
pub mod scheduler;
pub mod services;
pub mod time;
pub mod updater;

use std::time::Duration;

use chrono::Utc;
use database::connection::DatabaseConnection;
use notifications::TauriNotificationSender;
use platform::{ResolvedStorage, StorageMode};
use tauri::async_runtime::JoinHandle;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartManagerExt};
use tracing_subscriber::EnvFilter;

/// CLI flag passed by the OS autostart entry so the app launches quietly in the system tray.
pub const AUTOSTART_ARG: &str = "--autostart";

/// Returns true when the process arguments include the autostart flag.
pub fn is_autostart_launch<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter().any(|arg| arg.as_ref() == AUTOSTART_ARG)
}

/// Application-level runtime configuration.
#[derive(Debug, Default, Clone)]
pub struct AppConfig {
    pub portable_mode: bool,
}

/// Central shared application state managed by Tauri.
#[allow(dead_code)]
pub struct AppState {
    pub db: DatabaseConnection,
    pub config: AppConfig,
    pub storage: ResolvedStorage,
    pub restore_lock: tokio::sync::Mutex<()>,
    pub background_handles: Vec<JoinHandle<()>>,
}

impl AppState {
    fn new(db: DatabaseConnection, storage: ResolvedStorage) -> Self {
        let portable_mode = storage.mode == StorageMode::Portable;
        Self {
            db,
            config: AppConfig { portable_mode },
            storage,
            restore_lock: tokio::sync::Mutex::new(()),
            background_handles: Vec::new(),
        }
    }
}

fn init_logging() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("my_schedule_app_lib=info,tauri=info"));

    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .try_init();
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn setup_system_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show", "Display My Schedule", true, None::<&str>)?;
    let exit_item = MenuItem::with_id(app, "exit", "Exit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &exit_item])?;

    let mut tray_builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("My Schedule App")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "exit" => {
                tracing::info!("User exited application from system tray menu");
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                show_main_window(tray.app_handle());
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray_builder = tray_builder.icon(icon);
    }

    tray_builder.build(app)?;
    Ok(())
}

/// Configures and launches the Tauri desktop application.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();
    tracing::info!("Initializing My Schedule App");

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tracing::info!("Secondary launch detected; focusing existing main window");
            show_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_ARG]),
        ))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let fallback_dir = app.path().app_data_dir().ok();
            let resolved_storage =
                platform::resolve_runtime_storage(fallback_dir).map_err(|e| {
                    tracing::error!(error = %e, "Failed to resolve writable storage directory");
                    e
                })?;

            resolved_storage.paths.ensure_directories().map_err(|e| {
                tracing::error!(error = %e, "Failed to create application data directories");
                e
            })?;

            tracing::info!(
                mode = ?resolved_storage.mode,
                "Storage paths resolved"
            );

            platform::initialize_os_notifications(app.handle(), &resolved_storage.paths.data_dir);

            let (db, _health) = tauri::async_runtime::block_on(database::initialize(
                &resolved_storage.paths.database_path,
            ))
            .map_err(|e| {
                tracing::error!(error = %e, "Failed to initialize local SQLite database");
                e
            })?;

            let mut state = AppState::new(db, resolved_storage);

            // Spawn the in-process startup backup + reminder scheduler (catch-up + 30s tick).
            {
                let db_handle = state.db.clone();
                let paths_handle = state.storage.paths.clone();
                let app_handle = app.handle().clone();
                let handle = tauri::async_runtime::spawn(async move {
                    if let Ok(pool) = db_handle.require_pool() {
                        let settings = services::settings_service::get_settings(&pool)
                            .await
                            .unwrap_or_default();
                        if settings.auto_backup_enabled {
                            if let Err(err) = backup::run_startup_automatic_backup(
                                &pool,
                                &paths_handle,
                                Some(settings.auto_backup_retention as usize),
                            )
                            .await
                            {
                                tracing::error!(error = %err, "Startup automatic backup failed");
                            }
                        }
                    }

                    let sender = TauriNotificationSender::new(app_handle.clone());
                    if let Ok(pool) = db_handle.require_pool() {
                        match services::appointment_service::reconcile_missed_appointments(
                            &pool,
                            Utc::now(),
                        )
                        .await
                        {
                            Ok(newly_missed) if !newly_missed.is_empty() => {
                                let _ = app_handle.emit("appointments-missed", newly_missed.len());
                            }
                            Ok(_) => {}
                            Err(err) => {
                                tracing::error!(error = %err, "Startup missed-appointment reconciliation failed");
                            }
                        }

                        match scheduler::process_startup_catchup(&pool, Utc::now(), &sender).await {
                            Ok(summary) if summary.total_new_notifications() > 0 => {
                                let _ = app_handle.emit("reminders-updated", &summary);
                            }
                            Ok(_) => {}
                            Err(err) => {
                                tracing::error!(error = %err, "Startup reminder catch-up failed");
                            }
                        }
                    }

                    let mut ticker = tokio::time::interval(Duration::from_secs(10));
                    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                    // First tick completes immediately; consume it since startup catch-up just ran.
                    ticker.tick().await;

                    loop {
                        ticker.tick().await;
                        if let Ok(pool) = db_handle.require_pool() {
                            match services::appointment_service::reconcile_missed_appointments(
                                &pool,
                                Utc::now(),
                            )
                            .await
                            {
                                Ok(newly_missed) if !newly_missed.is_empty() => {
                                    let _ = app_handle.emit("appointments-missed", newly_missed.len());
                                }
                                Ok(_) => {}
                                Err(err) => {
                                    tracing::error!(error = %err, "Periodic missed-appointment reconciliation failed");
                                }
                            }

                            match scheduler::process_scheduler_tick(&pool, Utc::now(), &sender)
                                .await
                            {
                                Ok(summary) if summary.total_new_notifications() > 0 => {
                                    let _ = app_handle.emit("reminders-updated", &summary);
                                }
                                Ok(_) => {}
                                Err(err) => {
                                    tracing::error!(error = %err, "Periodic reminder scheduler tick failed");
                                }
                            }
                        }
                    }
                });
                state.background_handles.push(handle);
            }

            app.manage(state);

            if let (Some(window), Some(icon)) = (
                app.get_webview_window("main"),
                app.default_window_icon().cloned(),
            ) {
                if let Err(err) = window.set_icon(icon) {
                    tracing::warn!(error = %err, "Failed to apply runtime window icon");
                }
            }

            let tray_ready = match setup_system_tray(app) {
                Ok(()) => true,
                Err(err) => {
                    tracing::warn!(error = %err, "System tray initialization failed; continuing without tray icon");
                    false
                }
            };

            // If OS autostart is already enabled, refresh its executable path in case the
            // binary filename changed after a self-update (e.g. Linux AppImage v0.1.0 -> v0.1.1)
            // or the portable folder was moved.
            if matches!(app.autolaunch().is_enabled(), Ok(true)) {
                if let Err(err) = app.autolaunch().enable() {
                    tracing::warn!(error = %err, "Failed to refresh OS autostart executable path");
                }
            }

            let launched_via_autostart = is_autostart_launch(std::env::args());
            if launched_via_autostart && tray_ready {
                tracing::info!("Launched via system autostart; staying minimized in system tray");
            } else {
                show_main_window(app.handle());
            }

            tracing::info!("Application state initialized");
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    if let Err(err) = window.hide() {
                        tracing::warn!(error = %err, "Failed to hide main window to system tray");
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::get_storage_info,
            commands::get_database_health,
            commands::exit_app,
            commands::business::get_onboarding_status,
            commands::business::get_business_profile,
            commands::business::create_business_profile,
            commands::business::update_business_profile,
            commands::business::upload_business_logo,
            commands::business::get_business_logo,
            commands::business::remove_business_logo,
            commands::clients::list_clients,
            commands::clients::get_client,
            commands::clients::create_client,
            commands::clients::update_client,
            commands::clients::archive_client,
            commands::clients::restore_client,
            commands::clients::delete_client,
            commands::services::list_services,
            commands::services::get_service,
            commands::services::create_service,
            commands::services::update_service,
            commands::services::activate_service,
            commands::services::deactivate_service,
            commands::services::archive_service,
            commands::services::restore_service,
            commands::services::delete_service,
            commands::session_plans::list_session_plans,
            commands::session_plans::get_session_plan,
            commands::session_plans::create_session_plan,
            commands::session_plans::create_session_plan_with_appointments,
            commands::session_plans::update_session_plan,
            commands::session_plans::archive_session_plan,
            commands::session_plans::delete_session_plan,
            commands::appointments::list_appointments,
            commands::appointments::get_appointment,
            commands::appointments::check_appointment_overlaps,
            commands::appointments::create_appointment,
            commands::appointments::update_appointment,
            commands::appointments::reschedule_appointment,
            commands::appointments::complete_appointment,
            commands::appointments::cancel_appointment,
            commands::appointments::delete_appointment,
            commands::appointments::reconcile_missed_appointments,
            commands::appointments::list_unacknowledged_missed_appointments,
            commands::appointments::acknowledge_missed_appointments,
            commands::calendar::get_calendar_range,
            commands::reminders::list_notifications,
            commands::reminders::get_unread_notification_count,
            commands::reminders::mark_notification_read,
            commands::reminders::mark_all_notifications_read,
            commands::reminders::dismiss_notification,
            commands::reminders::list_upcoming_reminders,
            commands::reminders::run_reminder_check_now,
            commands::reminders::send_test_notification,
            commands::reports::get_dashboard_summary,
            commands::reports::get_operational_report,
            commands::backups::export_business_json,
            commands::backups::export_entity_csv,
            commands::backups::list_backups,
            commands::backups::create_manual_backup,
            commands::backups::validate_backup,
            commands::backups::restore_backup,
            commands::backups::create_selective_backup,
            commands::backups::list_selective_backups,
            commands::backups::restore_selective_backup,
            commands::settings::get_app_settings,
            commands::settings::update_app_settings,
            commands::settings::get_autostart_enabled,
            commands::settings::set_autostart_enabled,
            commands::updater::get_updater_info,
            commands::updater::check_for_updates,
            commands::updater::download_and_stage_update,
            commands::updater::apply_staged_update
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        tracing::error!(error = %err, "Failed to run My Schedule App");
    }
}

#[cfg(test)]
mod tests {
    use super::{is_autostart_launch, AUTOSTART_ARG};

    #[test]
    fn detects_autostart_cli_flag() {
        assert!(is_autostart_launch(["my-schedule-app", AUTOSTART_ARG]));
        assert!(!is_autostart_launch(["my-schedule-app"]));
        assert!(!is_autostart_launch(["my-schedule-app", "--other"]));
    }
}
