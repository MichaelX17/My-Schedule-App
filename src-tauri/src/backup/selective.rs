use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use uuid::Uuid;

use crate::backup::{self, BackupMetadata, BackupType};
use crate::errors::{AppError, AppResult};
use crate::models::client::Client;
use crate::models::service::Service;
use crate::platform::{self, AppPaths};
use crate::time;

pub const SELECTIVE_BACKUP_SCHEMA_VERSION: u32 = 1;

/// Entities included in a selective catalog backup.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SelectiveBackupScope {
    Clients,
    Services,
    ClientsAndServices,
}

impl SelectiveBackupScope {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Clients => "clients",
            Self::Services => "services",
            Self::ClientsAndServices => "clients_and_services",
        }
    }

    pub fn includes_clients(&self) -> bool {
        matches!(self, Self::Clients | Self::ClientsAndServices)
    }

    pub fn includes_services(&self) -> bool {
        matches!(self, Self::Services | Self::ClientsAndServices)
    }
}

#[derive(Debug, Clone, Serialize)]
struct SelectivePayloadBody<'a> {
    scope: SelectiveBackupScope,
    clients: &'a [Client],
    services: &'a [Service],
}

/// Versioned, SHA-256-verified JSON backup snapshot for Clients, Services, or Both.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelectiveBackupDocument {
    pub backup_schema_version: u32,
    pub app_name: String,
    pub app_version: String,
    pub scope: SelectiveBackupScope,
    pub created_at_utc: String,
    pub notes: Option<String>,
    pub clients: Vec<Client>,
    pub services: Vec<Service>,
    pub payload_sha256: String,
}

/// Summary metadata returned when creating or listing selective backups.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SelectiveBackupMetadata {
    pub filename: String,
    pub file_path: String,
    pub scope: SelectiveBackupScope,
    pub app_version: String,
    pub created_at_utc: String,
    pub size_bytes: u64,
    pub clients_count: usize,
    pub services_count: usize,
    pub notes: Option<String>,
}

/// Summary returned after restoring a selective backup.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SelectiveRestoreResult {
    pub restored_filename: String,
    pub scope: SelectiveBackupScope,
    pub clients_restored: usize,
    pub services_restored: usize,
    pub safety_backup: BackupMetadata,
}

fn compute_payload_sha256(
    scope: SelectiveBackupScope,
    clients: &[Client],
    services: &[Service],
) -> AppResult<String> {
    let body = SelectivePayloadBody {
        scope,
        clients,
        services,
    };
    let canonical = serde_json::to_vec(&body).map_err(|e| {
        AppError::Internal(format!("Failed to serialize selective backup payload: {e}"))
    })?;
    let mut hasher = Sha256::new();
    hasher.update(&canonical);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(64);
    for byte in digest {
        hex.push_str(&format!("{byte:02x}"));
    }
    Ok(hex)
}

fn resolve_selective_backup_path(paths: &AppPaths, filename: &str) -> AppResult<PathBuf> {
    let trimmed = filename.trim();
    if trimmed.is_empty() || !trimmed.starts_with("selective_") || !trimmed.ends_with(".json") {
        return Err(AppError::Validation(
            "Invalid selective backup filename.".into(),
        ));
    }
    platform::safe_join_child(&paths.manual_backups_dir, trimmed)
}

/// Creates a verified, versioned JSON backup of Clients, Services, or Both inside
/// `data/backups/manual/` using atomic write + rename.
pub async fn create_selective_backup(
    pool: &SqlitePool,
    paths: &AppPaths,
    scope: SelectiveBackupScope,
    notes: Option<String>,
) -> AppResult<SelectiveBackupMetadata> {
    fs::create_dir_all(&paths.manual_backups_dir)?;

    let clients = if scope.includes_clients() {
        sqlx::query_as::<_, Client>(
            r#"
            SELECT id, full_name, phone, email, address, notes,
                   is_archived, archived_at, created_at, updated_at
            FROM clients
            ORDER BY full_name ASC, id ASC
            "#,
        )
        .fetch_all(pool)
        .await?
    } else {
        Vec::new()
    };

    let services = if scope.includes_services() {
        sqlx::query_as::<_, Service>(
            r#"
            SELECT id, name, description, default_duration_minutes,
                   is_active, is_archived, archived_at, created_at, updated_at
            FROM services
            ORDER BY name ASC, id ASC
            "#,
        )
        .fetch_all(pool)
        .await?
    } else {
        Vec::new()
    };

    let now = Utc::now();
    let created_at_utc = time::format_utc_iso(now);
    let payload_sha256 = compute_payload_sha256(scope, &clients, &services)?;
    let clients_count = clients.len();
    let services_count = services.len();

    let clean_notes = notes
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let doc = SelectiveBackupDocument {
        backup_schema_version: SELECTIVE_BACKUP_SCHEMA_VERSION,
        app_name: "My Schedule App".to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        scope,
        created_at_utc: created_at_utc.clone(),
        notes: clean_notes.clone(),
        clients,
        services,
        payload_sha256,
    };

    let bytes = serde_json::to_vec_pretty(&doc).map_err(|e| {
        AppError::Internal(format!("Failed to serialize selective backup JSON: {e}"))
    })?;

    let stamp = now.format("%Y%m%d_%H%M%S_%3f");
    let short_id = &Uuid::new_v4().simple().to_string()[..8];
    let filename = format!("selective_{}_{}_{}.json", scope.as_str(), stamp, short_id);
    let tmp_name = format!(".{filename}.tmp");

    let final_path = platform::safe_join_child(&paths.manual_backups_dir, &filename)?;
    let tmp_path = platform::safe_join_child(&paths.manual_backups_dir, &tmp_name)?;

    let write_res = (|| -> std::io::Result<()> {
        let mut f = File::create(&tmp_path)?;
        f.write_all(&bytes)?;
        f.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::Io(err));
    }

    if let Err(err) = fs::rename(&tmp_path, &final_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::Io(err));
    }

    let size_bytes = bytes.len() as u64;
    tracing::info!(
        scope = scope.as_str(),
        clients_count,
        services_count,
        size_bytes,
        "Selective backup created"
    );

    Ok(SelectiveBackupMetadata {
        filename,
        file_path: final_path.to_string_lossy().into_owned(),
        scope,
        app_version: doc.app_version,
        created_at_utc,
        size_bytes,
        clients_count,
        services_count,
        notes: clean_notes,
    })
}

/// Lists all selective backups (`selective_*.json`) inside `data/backups/manual/`, newest first.
pub fn list_selective_backups(paths: &AppPaths) -> AppResult<Vec<SelectiveBackupMetadata>> {
    if !paths.manual_backups_dir.is_dir() {
        return Ok(Vec::new());
    }

    let mut list = Vec::new();
    for entry in fs::read_dir(&paths.manual_backups_dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.starts_with("selective_") || !name.ends_with(".json") {
            continue;
        }

        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(doc) = serde_json::from_str::<SelectiveBackupDocument>(&raw) else {
            continue;
        };
        let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);

        list.push(SelectiveBackupMetadata {
            filename: name.to_string(),
            file_path: path.to_string_lossy().into_owned(),
            scope: doc.scope,
            app_version: doc.app_version,
            created_at_utc: doc.created_at_utc,
            size_bytes,
            clients_count: doc.clients.len(),
            services_count: doc.services.len(),
            notes: doc.notes,
        });
    }

    list.sort_by(|a, b| {
        b.created_at_utc
            .cmp(&a.created_at_utc)
            .then_with(|| b.filename.cmp(&a.filename))
    });

    Ok(list)
}

/// Restores a verified selective backup of Clients, Services, or Both inside a single
/// SQLite transaction using FK-safe upserts (`ON CONFLICT(id) DO UPDATE`), after first
/// creating a verified pre-restore SQLite safety backup.
pub async fn restore_selective_backup(
    pool: &SqlitePool,
    paths: &AppPaths,
    filename: &str,
) -> AppResult<SelectiveRestoreResult> {
    let path = resolve_selective_backup_path(paths, filename)?;
    if !path.is_file() {
        return Err(AppError::NotFound(
            "Selective backup file was not found.".into(),
        ));
    }

    let raw = fs::read_to_string(&path)?;
    let doc: SelectiveBackupDocument = serde_json::from_str(&raw)
        .map_err(|_| AppError::Validation("Selective backup file is malformed.".into()))?;

    if doc.backup_schema_version > SELECTIVE_BACKUP_SCHEMA_VERSION {
        return Err(AppError::Validation(format!(
            "Selective backup schema v{} is newer than this app supports (v{}).",
            doc.backup_schema_version, SELECTIVE_BACKUP_SCHEMA_VERSION
        )));
    }

    let expected_sha = compute_payload_sha256(doc.scope, &doc.clients, &doc.services)?;
    if expected_sha != doc.payload_sha256.trim().to_ascii_lowercase() {
        return Err(AppError::Validation(
            "Selective backup failed SHA-256 integrity verification and cannot be restored.".into(),
        ));
    }

    // Create a pre-restore SQLite safety backup before modifying any records.
    let safety_backup = backup::create_backup(
        pool,
        paths,
        BackupType::Safety,
        Some(format!(
            "Pre-restore safety backup before selective restore of {filename}"
        )),
        None,
    )
    .await?;

    let mut tx = pool.begin().await?;
    let mut clients_restored = 0usize;
    let mut services_restored = 0usize;

    if doc.scope.includes_clients() {
        for c in &doc.clients {
            sqlx::query(
                r#"
                INSERT INTO clients (
                    id, full_name, phone, email, address, notes,
                    is_archived, archived_at, created_at, updated_at
                )
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                ON CONFLICT(id) DO UPDATE SET
                    full_name = excluded.full_name,
                    phone = excluded.phone,
                    email = excluded.email,
                    address = excluded.address,
                    notes = excluded.notes,
                    is_archived = excluded.is_archived,
                    archived_at = excluded.archived_at,
                    updated_at = excluded.updated_at
                "#,
            )
            .bind(&c.id)
            .bind(&c.full_name)
            .bind(&c.phone)
            .bind(&c.email)
            .bind(&c.address)
            .bind(&c.notes)
            .bind(c.is_archived)
            .bind(&c.archived_at)
            .bind(&c.created_at)
            .bind(&c.updated_at)
            .execute(&mut *tx)
            .await?;
            clients_restored += 1;
        }
    }

    if doc.scope.includes_services() {
        for s in &doc.services {
            sqlx::query(
                r#"
                INSERT INTO services (
                    id, name, description, default_duration_minutes,
                    is_active, is_archived, archived_at, created_at, updated_at
                )
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    description = excluded.description,
                    default_duration_minutes = excluded.default_duration_minutes,
                    is_active = excluded.is_active,
                    is_archived = excluded.is_archived,
                    archived_at = excluded.archived_at,
                    updated_at = excluded.updated_at
                "#,
            )
            .bind(&s.id)
            .bind(&s.name)
            .bind(&s.description)
            .bind(s.default_duration_minutes)
            .bind(s.is_active)
            .bind(s.is_archived)
            .bind(&s.archived_at)
            .bind(&s.created_at)
            .bind(&s.updated_at)
            .execute(&mut *tx)
            .await?;
            services_restored += 1;
        }
    }

    tx.commit().await?;

    tracing::info!(
        filename = %filename,
        scope = doc.scope.as_str(),
        clients_restored,
        services_restored,
        "Selective backup restored"
    );

    Ok(SelectiveRestoreResult {
        restored_filename: filename.to_string(),
        scope: doc.scope,
        clients_restored,
        services_restored,
        safety_backup,
    })
}
