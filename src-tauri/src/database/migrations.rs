use sqlx::migrate::Migrator;
use sqlx::SqlitePool;

use crate::errors::{AppError, AppResult};

/// Embedded source-controlled SQLite migrations from `src-tauri/migrations/`.
pub static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

/// Executes all pending source-controlled SQLite migrations idempotently.
///
/// SQLx tracks applied migrations in `_sqlx_migrations` with checksums and
/// executes each migration transactionally where supported by SQLite.
pub async fn run_migrations(pool: &SqlitePool) -> AppResult<()> {
    run_migrator(pool, &MIGRATOR).await
}

/// Runs an explicit `Migrator` against `pool` (used by `run_migrations` and tests).
///
/// Acquires a single connection with `PRAGMA foreign_keys = OFF` so SQLite table-rebuild
/// migrations preserve child rows safely, then immediately re-enables `PRAGMA foreign_keys = ON`
/// and verifies referential integrity with `PRAGMA foreign_key_check`.
pub async fn run_migrator(pool: &SqlitePool, migrator: &Migrator) -> AppResult<()> {
    let mut conn = pool.acquire().await.map_err(|err| {
        tracing::error!(error = %err, "Failed to acquire SQLite connection for migrations");
        AppError::MigrationFailed(err.to_string())
    })?;

    sqlx::query("PRAGMA foreign_keys = OFF")
        .execute(&mut *conn)
        .await
        .map_err(|err| AppError::MigrationFailed(err.to_string()))?;

    let run_result = migrator.run_direct(&mut *conn).await;

    let _ = sqlx::query("PRAGMA foreign_keys = ON")
        .execute(&mut *conn)
        .await;

    run_result.map_err(|err| {
        tracing::error!(error = %err, "Database migration execution failed");
        AppError::MigrationFailed(err.to_string())
    })?;

    let fk_violations: Vec<(String, i64, String, i64)> = sqlx::query_as("PRAGMA foreign_key_check")
        .fetch_all(&mut *conn)
        .await
        .map_err(|err| AppError::MigrationFailed(err.to_string()))?;

    if !fk_violations.is_empty() {
        return Err(AppError::MigrationFailed(format!(
            "Foreign key check failed after migrations ({} violation(s))",
            fk_violations.len()
        )));
    }

    Ok(())
}
