use chrono::{Duration, Utc};
use my_schedule_app_lib::backup::selective::{
    create_selective_backup, list_selective_backups, restore_selective_backup, SelectiveBackupScope,
};
use my_schedule_app_lib::database;
use my_schedule_app_lib::models::appointment::{
    CreateAppointmentInput, RescheduleAppointmentInput,
};
use my_schedule_app_lib::models::business::CreateBusinessProfileInput;
use my_schedule_app_lib::models::client::{CreateClientInput, UpdateClientInput};
use my_schedule_app_lib::models::service::{CreateServiceInput, UpdateServiceInput};
use my_schedule_app_lib::models::session_plan::{
    CreateSessionPlanWithAppointmentsInput, PlanSessionSlotInput,
};
use my_schedule_app_lib::platform::{self, AppPaths};
use my_schedule_app_lib::services::{
    appointment_service, business_service, client_service, reminder_service,
    service_catalog_service, session_plan_service,
};
use my_schedule_app_lib::{time, updater};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

fn make_temp_paths(label: &str) -> (PathBuf, AppPaths) {
    let root = std::env::temp_dir().join(format!(
        "my_schedule_audit_{}_{}",
        label,
        Uuid::new_v4().simple()
    ));
    fs::create_dir_all(&root).unwrap();
    let paths = AppPaths::from_root(&root);
    paths.ensure_directories().unwrap();
    (root, paths)
}

async fn setup_business(pool: &sqlx::SqlitePool) {
    business_service::create_business_profile(
        pool,
        &std::env::temp_dir(),
        CreateBusinessProfileInput {
            name: "Audit Studio".into(),
            address: None,
            city: None,
            region: None,
            postal_code: None,
            country: None,
            phone: None,
            email: None,
            website: None,
            timezone: "UTC".into(),
            logo_bytes: None,
        },
    )
    .await
    .unwrap();
}

#[tokio::test]
async fn missed_appointments_reconcile_acknowledge_and_reschedule() {
    let (root, paths) = make_temp_paths("missed");
    let (db, _) = database::initialize(&paths.database_path).await.unwrap();
    let pool = db.require_pool().unwrap();
    setup_business(&pool).await;

    let client = client_service::create_client(
        &pool,
        CreateClientInput {
            full_name: "Elena Vance".into(),
            phone: Some("+1-555-0101".into()),
            email: None,
            address: None,
            notes: None,
        },
    )
    .await
    .unwrap();

    let service = service_catalog_service::create_service(
        &pool,
        CreateServiceInput {
            name: "Consultation".into(),
            description: None,
            default_duration_minutes: 60,
        },
    )
    .await
    .unwrap();

    // Create a past scheduled appointment (ended 2 hours ago) and a future one (+3 days).
    let now = Utc::now();
    let past_start = (now - Duration::hours(3))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let past_end = (now - Duration::hours(2))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let future_start = (now + Duration::days(3))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let future_end = (now + Duration::days(3) + Duration::hours(1))
        .format("%Y-%m-%dT%H:%M")
        .to_string();

    let past_appt = appointment_service::create_appointment(
        &pool,
        CreateAppointmentInput {
            client_id: Some(client.id.clone()),
            inline_client: None,
            session_plan_id: None,
            start_local: past_start,
            end_local: past_end,
            dst_disambiguation: None,
            service_ids: vec![service.id.clone()],
            notes: None,
        },
    )
    .await
    .unwrap()
    .appointment;

    let future_appt = appointment_service::create_appointment(
        &pool,
        CreateAppointmentInput {
            client_id: Some(client.id.clone()),
            inline_client: None,
            session_plan_id: None,
            start_local: future_start,
            end_local: future_end,
            dst_disambiguation: None,
            service_ids: vec![service.id.clone()],
            notes: None,
        },
    )
    .await
    .unwrap()
    .appointment;

    // Before reconciliation, no unacknowledged missed appointments exist.
    assert!(
        appointment_service::list_unacknowledged_missed_appointments(&pool)
            .await
            .unwrap()
            .is_empty()
    );

    // Reconcile at `now`: only the past appointment becomes `missed`.
    let newly_missed = appointment_service::reconcile_missed_appointments(&pool, now)
        .await
        .unwrap();
    assert_eq!(newly_missed.len(), 1);
    assert_eq!(newly_missed[0].id, past_appt.id);
    assert_eq!(newly_missed[0].status, "missed");

    // Future appointment remains `scheduled`.
    let reloaded_future = appointment_service::get_appointment(&pool, &future_appt.id)
        .await
        .unwrap();
    assert_eq!(reloaded_future.status, "scheduled");

    // Unacknowledged missed list returns the missed appointment.
    let unacked = appointment_service::list_unacknowledged_missed_appointments(&pool)
        .await
        .unwrap();
    assert_eq!(unacked.len(), 1);
    assert_eq!(unacked[0].id, past_appt.id);

    // Acknowledging clears it from the unacknowledged modal list, while keeping status = missed.
    let acked_count = appointment_service::acknowledge_missed_appointments(&pool, None)
        .await
        .unwrap();
    assert_eq!(acked_count, 1);
    assert!(
        appointment_service::list_unacknowledged_missed_appointments(&pool)
            .await
            .unwrap()
            .is_empty()
    );
    let still_missed = appointment_service::get_appointment(&pool, &past_appt.id)
        .await
        .unwrap();
    assert_eq!(still_missed.status, "missed");

    // Rescheduling a missed appointment to the future restores status to `scheduled` and creates reminders.
    let new_start = (now + Duration::days(5))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let new_end = (now + Duration::days(5) + Duration::hours(1))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let rescheduled = appointment_service::reschedule_appointment(
        &pool,
        RescheduleAppointmentInput {
            id: past_appt.id.clone(),
            start_local: new_start,
            end_local: new_end,
            dst_disambiguation: None,
        },
    )
    .await
    .unwrap()
    .appointment;
    assert_eq!(rescheduled.status, "scheduled");

    let upcoming_reminders = reminder_service::list_upcoming_reminders(&pool)
        .await
        .unwrap();
    assert!(upcoming_reminders
        .iter()
        .any(|r| r.appointment_id == past_appt.id));

    db.close().await;
    let _ = fs::remove_dir_all(&root);
}

#[tokio::test]
async fn selective_backups_clients_services_and_both_restore_safely() {
    let (root, paths) = make_temp_paths("selective");
    let (db, _) = database::initialize(&paths.database_path).await.unwrap();
    let pool = db.require_pool().unwrap();
    setup_business(&pool).await;

    let client = client_service::create_client(
        &pool,
        CreateClientInput {
            full_name: "Original Client".into(),
            phone: Some("111-222".into()),
            email: None,
            address: None,
            notes: None,
        },
    )
    .await
    .unwrap();

    let service = service_catalog_service::create_service(
        &pool,
        CreateServiceInput {
            name: "Original Service".into(),
            description: Some("Initial".into()),
            default_duration_minutes: 45,
        },
    )
    .await
    .unwrap();

    // 1. Create Clients-only, Services-only, and Both selective backups.
    let b_clients = create_selective_backup(&pool, &paths, SelectiveBackupScope::Clients, None)
        .await
        .unwrap();
    assert_eq!(b_clients.clients_count, 1);
    assert_eq!(b_clients.services_count, 0);

    let b_services = create_selective_backup(&pool, &paths, SelectiveBackupScope::Services, None)
        .await
        .unwrap();
    assert_eq!(b_services.clients_count, 0);
    assert_eq!(b_services.services_count, 1);

    let b_both = create_selective_backup(
        &pool,
        &paths,
        SelectiveBackupScope::ClientsAndServices,
        Some("Both snapshot".into()),
    )
    .await
    .unwrap();
    assert_eq!(b_both.clients_count, 1);
    assert_eq!(b_both.services_count, 1);

    let listed = list_selective_backups(&paths).unwrap();
    assert_eq!(listed.len(), 3);

    // 2. Mutate both records.
    client_service::update_client(
        &pool,
        UpdateClientInput {
            id: client.id.clone(),
            full_name: "Mutated Client".into(),
            phone: None,
            email: None,
            address: None,
            notes: None,
        },
    )
    .await
    .unwrap();
    service_catalog_service::update_service(
        &pool,
        UpdateServiceInput {
            id: service.id.clone(),
            name: "Mutated Service".into(),
            description: None,
            default_duration_minutes: 90,
        },
    )
    .await
    .unwrap();

    // 3. Restore Clients-only: Client reverts, Service stays mutated.
    let res_clients = restore_selective_backup(&pool, &paths, &b_clients.filename)
        .await
        .unwrap();
    assert_eq!(res_clients.clients_restored, 1);
    assert_eq!(res_clients.services_restored, 0);
    assert_eq!(
        client_service::get_client(&pool, &client.id)
            .await
            .unwrap()
            .full_name,
        "Original Client"
    );
    assert_eq!(
        service_catalog_service::get_service(&pool, &service.id)
            .await
            .unwrap()
            .name,
        "Mutated Service"
    );

    // 4. Restore Both: Service reverts too!
    let res_both = restore_selective_backup(&pool, &paths, &b_both.filename)
        .await
        .unwrap();
    assert_eq!(res_both.clients_restored, 1);
    assert_eq!(res_both.services_restored, 1);
    assert_eq!(
        service_catalog_service::get_service(&pool, &service.id)
            .await
            .unwrap()
            .name,
        "Original Service"
    );

    // 5. Tampering with a selective backup file is rejected by SHA-256 verification.
    let tampered_path = paths.manual_backups_dir.join(&b_services.filename);
    let raw = fs::read_to_string(&tampered_path).unwrap();
    fs::write(&tampered_path, raw.replace("Original Service", "Tampered")).unwrap();
    let err = restore_selective_backup(&pool, &paths, &b_services.filename)
        .await
        .unwrap_err();
    assert!(err.to_string().contains("SHA-256"));

    db.close().await;
    let _ = fs::remove_dir_all(&root);
}

#[tokio::test]
async fn session_plan_appointments_create_linked_reminders() {
    let (root, paths) = make_temp_paths("plan_reminders");
    let (db, _) = database::initialize(&paths.database_path).await.unwrap();
    let pool = db.require_pool().unwrap();
    setup_business(&pool).await;

    let client = client_service::create_client(
        &pool,
        CreateClientInput {
            full_name: "Plan Client".into(),
            phone: None,
            email: None,
            address: None,
            notes: None,
        },
    )
    .await
    .unwrap();

    let service = service_catalog_service::create_service(
        &pool,
        CreateServiceInput {
            name: "Coaching".into(),
            description: None,
            default_duration_minutes: 60,
        },
    )
    .await
    .unwrap();

    let now = Utc::now();
    let s1_start = (now + Duration::days(3))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let s1_end = (now + Duration::days(3) + Duration::hours(1))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let s2_start = (now + Duration::days(10))
        .format("%Y-%m-%dT%H:%M")
        .to_string();
    let s2_end = (now + Duration::days(10) + Duration::hours(1))
        .format("%Y-%m-%dT%H:%M")
        .to_string();

    let created = session_plan_service::create_session_plan_with_appointments(
        &pool,
        CreateSessionPlanWithAppointmentsInput {
            client_id: client.id.clone(),
            title: "2-Session Plan".into(),
            description: None,
            planned_sessions: 2,
            service_ids: vec![service.id.clone()],
            sessions: vec![
                PlanSessionSlotInput {
                    start_local: s1_start,
                    end_local: s1_end,
                    dst_disambiguation: None,
                    notes: None,
                },
                PlanSessionSlotInput {
                    start_local: s2_start,
                    end_local: s2_end,
                    dst_disambiguation: None,
                    notes: None,
                },
            ],
        },
    )
    .await
    .unwrap();

    assert_eq!(created.appointments.len(), 2);
    let reminders = reminder_service::list_upcoming_reminders(&pool)
        .await
        .unwrap();
    // Each future appointment > 24h away gets 2 reminders (one_day_before + one_hour_before).
    assert_eq!(reminders.len(), 4);
    for appt in &created.appointments {
        let count = reminders
            .iter()
            .filter(|r| r.appointment_id == appt.id)
            .count();
        assert_eq!(count, 2);
    }

    db.close().await;
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn platform_modular_updater_scripts_and_path_guard() {
    let (win_name, win_script) =
        platform::build_update_apply_script("windows-x86_64", "MyScheduleApp-v0.2.0.zip");
    assert_eq!(win_name, "apply-update.ps1");
    assert!(win_script.contains("TargetExe"));
    assert!(win_script.contains("Expand-Archive"));

    let (lin_name, lin_script) =
        platform::build_update_apply_script("linux-x86_64", "MyScheduleApp-v0.2.0.AppImage");
    assert_eq!(lin_name, "apply-update.sh");
    assert!(lin_script.contains("APPIMAGE"));
    assert!(lin_script.contains("chmod +x"));

    let (root, paths) = make_temp_paths("updater_guard");
    let outside_script = root.join("evil.sh");
    fs::write(&outside_script, "#!/bin/sh\necho hi\n").unwrap();
    let _ = time::now_utc_iso();
    let err = updater::apply_staged_update(&paths, &outside_script).unwrap_err();
    assert!(
        err.to_string().contains("staged") || err.to_string().contains("not found"),
        "unexpected error: {err}"
    );
    let _ = fs::remove_dir_all(&root);
}
