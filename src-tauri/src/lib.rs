use sysinfo::{ProcessesToUpdate, System};
use tauri::{Manager, path::BaseDirectory};
use tauri_plugin_autostart::MacosLauncher;

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
struct AutoPunchDecision {
    action: String,
    process_name: Option<String>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
struct ProcessSearchResult {
    query: String,
    processes: Vec<ProcessSearchItem>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
struct ProcessSearchItem {
    process_name: String,
    executable_path: String,
}

fn find_matching_process_executable_path(exe_path: &str) -> Option<String> {
    let normalized = exe_path.trim().to_lowercase();

    if normalized.is_empty() {
        return None;
    }

    let mut system = System::new_all();
    let _ = system.refresh_processes(ProcessesToUpdate::All, true);

    for process in system.processes().values() {
        if let Some(path) = process.exe() {
            if path.to_string_lossy().to_lowercase() == normalized {
                return Some(path.to_string_lossy().to_string());
            }
        }
    }

    None
}

fn find_processes(query: &str) -> Vec<ProcessSearchItem> {
    let normalized = query.trim().to_lowercase();

    if normalized.is_empty() {
        return Vec::new();
    }

    let mut system = System::new_all();
    let _ = system.refresh_processes(ProcessesToUpdate::All, true);

    system
        .processes()
        .values()
        .filter_map(|process| {
            let process_name = process.name().to_string_lossy().to_string();
            if process_name.to_lowercase().contains(&normalized) {
                process.exe().map(|path| ProcessSearchItem {
                    process_name,
                    executable_path: path.to_string_lossy().to_string(),
                })
            } else {
                None
            }
        })
        .collect()
}

#[tauri::command]
#[allow(non_snake_case)]
fn detect_auto_punch_action(query: &str, hasActiveRecord: bool) -> AutoPunchDecision {
    let matched = find_matching_process_executable_path(query);

    if matched.is_some() && !hasActiveRecord {
        return AutoPunchDecision {
            action: "start".to_string(),
            process_name: matched,
        };
    }

    if matched.is_none() && hasActiveRecord {
        return AutoPunchDecision {
            action: "stop".to_string(),
            process_name: None,
        };
    }

    AutoPunchDecision {
        action: "none".to_string(),
        process_name: matched,
    }
}

#[tauri::command]
fn search_processes(query: &str) -> ProcessSearchResult {
    let trimmed = query.trim();

    ProcessSearchResult {
        query: trimmed.to_string(),
        processes: find_processes(trimmed),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            detect_auto_punch_action,
            search_processes
        ])
.setup(|app| {
       let path = app.path().resolve("path/to/something", BaseDirectory::AppConfig)?;
       println!("Resolved path: {}", path.display());
       Ok(())
     })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
