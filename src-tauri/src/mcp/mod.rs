//! stdio MCP server, started with `record-dog --mcp`.
//!
//! It writes directly to the same SQLite database the app uses, so it works
//! whether or not the app is running.

mod store;

use std::path::PathBuf;

use chrono::{DateTime, Local, NaiveDateTime, TimeZone};
use rmcp::handler::server::{router::tool::ToolRouter, wrapper::Parameters};
use rmcp::model::{Implementation, ServerCapabilities, ServerConfig};
use rmcp::transport::stdio;
use rmcp::{tool, tool_handler, tool_router, ServerHandler, ServiceExt};
use schemars::JsonSchema;
use serde::Deserialize;
use sqlx::sqlite::SqlitePool;
use tokio::sync::{Mutex, OnceCell};

use store::Record;

const NAIVE_TIME_FORMATS: [&str; 4] = [
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
];

/// Parses RFC 3339 (`2026-09-18T10:00:00+09:00`). Times without an offset are
/// interpreted in `tz`.
fn parse_time<Tz: TimeZone>(input: &str, tz: &Tz) -> Result<i64, String> {
    let trimmed = input.trim();

    if let Ok(time) = DateTime::parse_from_rfc3339(trimmed) {
        return Ok(time.timestamp());
    }

    NAIVE_TIME_FORMATS
        .iter()
        .find_map(|format| NaiveDateTime::parse_from_str(trimmed, format).ok())
        .and_then(|naive| tz.from_local_datetime(&naive).earliest())
        .map(|time| time.timestamp())
        .ok_or_else(|| {
            format!("Invalid time \"{trimmed}\". Use RFC 3339 such as 2026-09-18T10:00:00+09:00.")
        })
}

fn format_time(timestamp: i64) -> String {
    Local
        .timestamp_opt(timestamp, 0)
        .single()
        .map(|time| time.to_rfc3339())
        .unwrap_or_else(|| timestamp.to_string())
}

fn record_to_json(record: &Record) -> serde_json::Value {
    serde_json::json!({
        "id": record.id,
        "start_time": format_time(record.start_time),
        "end_time": record.end_time.map(format_time),
        "description": record.description,
        "category": record.category_name,
    })
}

fn to_pretty_json(value: &serde_json::Value) -> String {
    serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string())
}

fn now() -> i64 {
    Local::now().timestamp()
}

#[derive(Debug, Deserialize, JsonSchema)]
struct AddRecordParams {
    /// Start time in RFC 3339 (e.g. 2026-09-18T10:00:00+09:00). Without an offset it is treated as the user's local time.
    start_time: String,
    /// End time in the same format as start_time. Omit to leave the record in progress.
    #[serde(default)]
    end_time: Option<String>,
    /// What was worked on.
    #[serde(default)]
    description: Option<String>,
    /// Category name (e.g. "Work"). Omit for no category.
    #[serde(default)]
    category: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct StartRecordParams {
    /// What is being worked on.
    #[serde(default)]
    description: Option<String>,
    /// Category name (e.g. "Work"). Omit for no category.
    #[serde(default)]
    category: Option<String>,
}

#[derive(Clone)]
struct RecordDogServer {
    db_path: PathBuf,
    pool: std::sync::Arc<OnceCell<SqlitePool>>,
    /// rmcp handles requests concurrently; tool calls are serialized so that
    /// start_record's "only one in progress" check cannot race.
    call_lock: std::sync::Arc<Mutex<()>>,
    instructions: String,
    tool_router: ToolRouter<Self>,
}

impl RecordDogServer {
    async fn pool(&self) -> Result<&SqlitePool, String> {
        self.pool
            .get_or_try_init(|| store::open(&self.db_path))
            .await
    }

    async fn category_id(&self, category: Option<&str>) -> Result<Option<i64>, String> {
        match category.map(str::trim).filter(|name| !name.is_empty()) {
            Some(name) => Ok(Some(
                store::resolve_category_id(self.pool().await?, name).await?,
            )),
            None => Ok(None),
        }
    }
}

#[tool_router]
impl RecordDogServer {
    fn new(db_path: PathBuf, category_names: Option<Vec<String>>) -> Self {
        let mut instructions = String::from(
            "Record Dog is a work time tracker. Use add_record to log past work with start/end times, \
             and start_record / stop_record to punch in and out now. \
             Times are RFC 3339; include the user's UTC offset.",
        );
        if let Some(names) = category_names {
            instructions.push_str(&format!(" Available categories: {}.", names.join(", ")));
        }

        Self {
            db_path,
            pool: Default::default(),
            call_lock: Default::default(),
            instructions,
            tool_router: Self::tool_router(),
        }
    }

    #[tool(
        description = "Add a work time record with a start time and optional end time, description and category."
    )]
    async fn add_record(
        &self,
        Parameters(params): Parameters<AddRecordParams>,
    ) -> Result<String, String> {
        let _guard = self.call_lock.lock().await;
        let start_time = parse_time(&params.start_time, &Local)?;
        let end_time = params
            .end_time
            .as_deref()
            .filter(|value| !value.trim().is_empty())
            .map(|value| parse_time(value, &Local))
            .transpose()?;
        let category_id = self.category_id(params.category.as_deref()).await?;

        let record = store::add_record(
            self.pool().await?,
            start_time,
            end_time,
            params.description.as_deref().unwrap_or_default(),
            category_id,
        )
        .await?;

        Ok(to_pretty_json(&record_to_json(&record)))
    }

    #[tool(
        description = "Start recording work now (punch in). Fails if a manually started record is already in progress."
    )]
    async fn start_record(
        &self,
        Parameters(params): Parameters<StartRecordParams>,
    ) -> Result<String, String> {
        let _guard = self.call_lock.lock().await;
        let category_id = self.category_id(params.category.as_deref()).await?;

        let record = store::start_record(
            self.pool().await?,
            now(),
            params.description.as_deref().unwrap_or_default(),
            category_id,
        )
        .await?;

        Ok(to_pretty_json(&record_to_json(&record)))
    }

    #[tool(
        description = "Stop the record in progress now (punch out). Records started automatically by process monitoring are not affected."
    )]
    async fn stop_record(&self) -> Result<String, String> {
        let _guard = self.call_lock.lock().await;
        let stopped = store::stop_record(self.pool().await?, now()).await?;

        if stopped.is_empty() {
            return Ok("No record is in progress.".to_string());
        }

        Ok(to_pretty_json(&serde_json::Value::Array(
            stopped.iter().map(record_to_json).collect(),
        )))
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for RecordDogServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new("record-dog", env!("CARGO_PKG_VERSION")))
            .with_instructions(self.instructions.clone())
    }
}

async fn serve() -> Result<(), String> {
    let db_path = store::default_db_path()?;

    // Categories are only a hint in the instructions; tool calls report DB errors themselves.
    let category_names = match store::open(&db_path).await {
        Ok(pool) => {
            let names = store::list_category_names(&pool).await.ok();
            pool.close().await;
            names
        }
        Err(error) => {
            eprintln!("record-dog mcp: {error}");
            None
        }
    };

    let service = RecordDogServer::new(db_path, category_names)
        .serve(stdio())
        .await
        .map_err(|e| e.to_string())?;
    service.waiting().await.map_err(|e| e.to_string())?;

    Ok(())
}

pub fn run() {
    let result = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .map_err(|e| e.to_string())
        .and_then(|runtime| runtime.block_on(serve()));

    if let Err(error) = result {
        eprintln!("record-dog mcp: {error}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;

    #[test]
    fn parses_rfc3339_with_offset() {
        let utc = FixedOffset::east_opt(0).unwrap();
        assert_eq!(parse_time("1970-01-01T09:00:00+09:00", &utc), Ok(0));
    }

    #[test]
    fn parses_naive_time_in_given_timezone() {
        let jst = FixedOffset::east_opt(9 * 3600).unwrap();
        assert_eq!(parse_time("1970-01-01T09:00:00", &jst), Ok(0));
        assert_eq!(parse_time("1970-01-01 09:30", &jst), Ok(1800));
    }

    #[test]
    fn rejects_invalid_time() {
        let utc = FixedOffset::east_opt(0).unwrap();
        assert!(parse_time("tomorrow", &utc).is_err());
    }
}
