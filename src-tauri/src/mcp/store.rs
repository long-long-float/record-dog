use std::path::{Path, PathBuf};
use std::time::Duration;

use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions};

const APP_IDENTIFIER: &str = "com.curiodriven.record-dog";
const DB_FILE_NAME: &str = "record_dog.db";

const RECORD_SELECT: &str = "SELECT
      record.id,
      record.start_time,
      record.end_time,
      record.description,
      COALESCE(direct_cat.name, proc_cat.name) AS category_name
    FROM record
    LEFT JOIN process_config ON process_config.id = record.process_config_id
    LEFT JOIN category AS proc_cat ON proc_cat.id = process_config.category_id
    LEFT JOIN category AS direct_cat ON direct_cat.id = record.category_id";

#[derive(Debug, Clone, PartialEq, sqlx::FromRow)]
pub struct Record {
    pub id: i64,
    pub start_time: i64,
    pub end_time: Option<i64>,
    pub description: String,
    pub category_name: Option<String>,
}

/// Resolves the same path that tauri-plugin-sql uses for `sqlite:record_dog.db`
/// (the app config directory). `RECORD_DOG_DB_PATH` overrides it.
pub fn default_db_path() -> Result<PathBuf, String> {
    if let Some(path) = std::env::var_os("RECORD_DOG_DB_PATH") {
        return Ok(PathBuf::from(path));
    }

    dirs::config_dir()
        .map(|dir| dir.join(APP_IDENTIFIER).join(DB_FILE_NAME))
        .ok_or_else(|| "Could not resolve the config directory.".to_string())
}

pub async fn open(path: &Path) -> Result<SqlitePool, String> {
    let not_initialized = || {
        format!(
            "Record Dog database is not initialized at {}. Launch Record Dog once first.",
            path.display()
        )
    };

    if !path.exists() {
        return Err(not_initialized());
    }

    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(false)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await
        .map_err(|e| e.to_string())?;

    let (record_table_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'record'",
    )
    .fetch_one(&pool)
    .await
    .map_err(|e| e.to_string())?;

    if record_table_count == 0 {
        return Err(not_initialized());
    }

    Ok(pool)
}

pub async fn list_category_names(pool: &SqlitePool) -> Result<Vec<String>, String> {
    sqlx::query_scalar("SELECT name FROM category ORDER BY id ASC")
        .fetch_all(pool)
        .await
        .map_err(|e| e.to_string())
}

/// Looks up a category by exact name first, then case-insensitively.
pub async fn resolve_category_id(pool: &SqlitePool, name: &str) -> Result<i64, String> {
    let normalized = name.trim();

    let id: Option<i64> = sqlx::query_scalar(
        "SELECT id FROM category
         WHERE name = ?1 COLLATE NOCASE
         ORDER BY name = ?1 DESC, id ASC
         LIMIT 1",
    )
    .bind(normalized)
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?;

    match id {
        Some(id) => Ok(id),
        None => {
            let names = list_category_names(pool).await?;
            Err(format!(
                "Category \"{}\" was not found. Available categories: {}",
                normalized,
                names.join(", ")
            ))
        }
    }
}

async fn fetch_record(pool: &SqlitePool, record_id: i64) -> Result<Record, String> {
    sqlx::query_as(&format!("{RECORD_SELECT} WHERE record.id = ?"))
        .bind(record_id)
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())
}

pub async fn add_record(
    pool: &SqlitePool,
    start_time: i64,
    end_time: Option<i64>,
    description: &str,
    category_id: Option<i64>,
) -> Result<Record, String> {
    if let Some(end_time) = end_time {
        if end_time < start_time {
            return Err("end_time must be after start_time.".to_string());
        }
    }

    let result = sqlx::query(
        "INSERT INTO record (start_time, end_time, description, is_auto, category_id) VALUES (?, ?, ?, 0, ?)",
    )
    .bind(start_time)
    .bind(end_time)
    .bind(description.trim())
    .bind(category_id)
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    fetch_record(pool, result.last_insert_rowid()).await
}

pub async fn active_manual_records(pool: &SqlitePool) -> Result<Vec<Record>, String> {
    sqlx::query_as(&format!(
        "{RECORD_SELECT} WHERE record.end_time IS NULL AND record.is_auto = 0 ORDER BY record.start_time DESC"
    ))
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())
}

/// Starts a manual record. Only one manual record can be in progress at a time.
pub async fn start_record(
    pool: &SqlitePool,
    now: i64,
    description: &str,
    category_id: Option<i64>,
) -> Result<Record, String> {
    if let Some(active) = active_manual_records(pool).await?.first() {
        return Err(format!(
            "A record is already in progress (id: {}, description: \"{}\"). Stop it before starting a new one.",
            active.id, active.description
        ));
    }

    add_record(pool, now, None, description, category_id).await
}

/// Stops all in-progress manual records. Auto records are left to the process monitor.
pub async fn stop_record(pool: &SqlitePool, now: i64) -> Result<Vec<Record>, String> {
    let active = active_manual_records(pool).await?;

    for record in &active {
        sqlx::query("UPDATE record SET end_time = ? WHERE id = ? AND end_time IS NULL")
            .bind(now)
            .bind(record.id)
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
    }

    let mut stopped = Vec::with_capacity(active.len());
    for record in active {
        stopped.push(fetch_record(pool, record.id).await?);
    }

    Ok(stopped)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Mirrors the schema created by `getDb()` in `src/lib/db.ts`.
    async fn test_pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();

        for sql in [
            "CREATE TABLE record (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              start_time INTEGER NOT NULL,
              end_time INTEGER,
              description TEXT NOT NULL DEFAULT '',
              is_auto INTEGER NOT NULL DEFAULT 0,
              process_config_id INTEGER,
              category_id INTEGER
            )",
            "CREATE TABLE process_config (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              executable_path TEXT NOT NULL DEFAULT '',
              window_title TEXT NOT NULL DEFAULT '',
              category_id INTEGER
            )",
            "CREATE TABLE category (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL UNIQUE,
              color TEXT
            )",
            "INSERT INTO category (name) VALUES ('Home'), ('Work')",
        ] {
            sqlx::query(sql).execute(&pool).await.unwrap();
        }

        pool
    }

    #[tokio::test]
    async fn adds_record_with_category() {
        let pool = test_pool().await;
        let work = resolve_category_id(&pool, "work").await.unwrap();

        let record = add_record(&pool, 100, Some(200), "  write docs ", Some(work))
            .await
            .unwrap();

        assert_eq!(record.start_time, 100);
        assert_eq!(record.end_time, Some(200));
        assert_eq!(record.description, "write docs");
        assert_eq!(record.category_name.as_deref(), Some("Work"));
    }

    #[tokio::test]
    async fn rejects_end_before_start() {
        let pool = test_pool().await;
        assert!(add_record(&pool, 200, Some(100), "", None).await.is_err());
    }

    #[tokio::test]
    async fn unknown_category_lists_available_names() {
        let pool = test_pool().await;
        let error = resolve_category_id(&pool, "Hobby").await.unwrap_err();
        assert!(error.contains("Home, Work"));
    }

    #[tokio::test]
    async fn start_and_stop_manual_record() {
        let pool = test_pool().await;

        let started = start_record(&pool, 1000, "task", None).await.unwrap();
        assert_eq!(started.end_time, None);
        assert!(start_record(&pool, 1001, "other", None).await.is_err());

        let stopped = stop_record(&pool, 1600).await.unwrap();
        assert_eq!(stopped.len(), 1);
        assert_eq!(stopped[0].id, started.id);
        assert_eq!(stopped[0].end_time, Some(1600));

        assert!(stop_record(&pool, 1700).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn stop_leaves_auto_records_running() {
        let pool = test_pool().await;
        sqlx::query(
            "INSERT INTO record (start_time, description, is_auto) VALUES (1000, 'auto', 1)",
        )
        .execute(&pool)
        .await
        .unwrap();

        assert!(stop_record(&pool, 1600).await.unwrap().is_empty());
        let (open_count,): (i64,) =
            sqlx::query_as("SELECT COUNT(*) FROM record WHERE end_time IS NULL")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(open_count, 1);
    }
}
