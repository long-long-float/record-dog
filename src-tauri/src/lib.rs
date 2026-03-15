use sysinfo::{ProcessesToUpdate, System};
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
    process_names: Vec<String>,
}

fn find_matching_process_name(query: &str) -> Option<String> {
    let normalized = query.trim().to_lowercase();

    if normalized.is_empty() {
        return None;
    }

    let mut system = System::new_all();
    let _ = system.refresh_processes(ProcessesToUpdate::All, true);

    for process in system.processes().values() {
        let name = process.name().to_string_lossy().to_string();
        if name.to_lowercase().contains(&normalized) {
            return Some(name);
        }
    }

    None
}

fn find_process_names(query: &str) -> Vec<String> {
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
            let name = process.name().to_string_lossy().to_string();
            if name.to_lowercase().contains(&normalized) {
                Some(name)
            } else {
                None
            }
        })
        .collect()
}

#[tauri::command]
#[allow(non_snake_case)]
fn detect_auto_punch_action(query: &str, hasActiveRecord: bool) -> AutoPunchDecision {
    let matched = find_matching_process_name(query);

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
        process_names: find_process_names(trimmed),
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
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
