use std::collections::HashMap;
use std::fs;
use std::process::Command;

use sysinfo::{ProcessesToUpdate, System};
use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;

pub mod mcp;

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
    pid: u32,
    process_name: String,
    executable_path: String,
    window_titles: Vec<String>,
}

struct WindowInfo {
    pid: u32,
    title: String,
}

fn has_matching_window_title(window_titles: &[String], window_title: &str) -> bool {
    let normalized = window_title.trim().to_lowercase();

    if normalized.is_empty() {
        return true;
    }

    window_titles
        .iter()
        .any(|title| title.to_lowercase().contains(&normalized))
}

fn matches_process_search(
    process_name: &str,
    window_titles: &[String],
    normalized_query: &str,
) -> bool {
    process_name.to_lowercase().contains(normalized_query)
        || has_matching_window_title(window_titles, normalized_query)
}

#[cfg(target_os = "windows")]
fn enumerate_windows() -> Vec<WindowInfo> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt};

    type Bool = i32;
    type Dword = u32;
    type Hwnd = isize;
    type LParam = isize;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn EnumWindows(
            lp_enum_func: Option<unsafe extern "system" fn(Hwnd, LParam) -> Bool>,
            l_param: LParam,
        ) -> Bool;
        fn GetWindowTextLengthW(hwnd: Hwnd) -> i32;
        fn GetWindowTextW(hwnd: Hwnd, lp_string: *mut u16, n_max_count: i32) -> i32;
        fn GetWindowThreadProcessId(hwnd: Hwnd, lpdw_process_id: *mut Dword) -> Dword;
        fn IsWindowVisible(hwnd: Hwnd) -> Bool;
    }

    unsafe extern "system" fn collect_window_titles(hwnd: Hwnd, l_param: LParam) -> Bool {
        // SAFETY: `l_param` is created from `&mut Vec<WindowInfo>` immediately before calling
        // `EnumWindows`, and the callback is only invoked during that synchronous call.
        let windows = unsafe { &mut *(l_param as *mut Vec<WindowInfo>) };
        let mut process_id = 0;

        unsafe {
            GetWindowThreadProcessId(hwnd, &mut process_id);
        }

        if unsafe { IsWindowVisible(hwnd) } == 0 {
            return 1;
        }

        let length = unsafe { GetWindowTextLengthW(hwnd) };
        if length <= 0 {
            return 1;
        }

        let mut buffer = vec![0u16; length as usize + 1];
        let written = unsafe { GetWindowTextW(hwnd, buffer.as_mut_ptr(), buffer.len() as i32) };

        if written > 0 {
            let title = OsString::from_wide(&buffer[..written as usize])
                .to_string_lossy()
                .trim()
                .to_string();

            if !title.is_empty() {
                windows.push(WindowInfo {
                    pid: process_id,
                    title,
                });
            }
        }

        1
    }

    let mut windows = Vec::new();

    unsafe {
        let _ = EnumWindows(
            Some(collect_window_titles),
            &mut windows as *mut Vec<WindowInfo> as LParam,
        );
    }

    windows
}

#[cfg(target_os = "macos")]
fn enumerate_windows() -> Vec<WindowInfo> {
    use core_foundation::string::CFString;
    use core_graphics::{
        access::ScreenCaptureAccess,
        window::{
            create_description_from_array, create_window_list, kCGNullWindowID,
            kCGWindowListOptionAll,
        },
    };

    // TODO: requestは設定画面などでユーザーのアクションに応じてするように修正する
    let acs = ScreenCaptureAccess;
    if !acs.preflight() {
        acs.request();
    }

    let pid_key = CFString::new("kCGWindowOwnerPID");
    let name_key = CFString::new("kCGWindowName");

    let Some(window_list) = create_window_list(kCGWindowListOptionAll, kCGNullWindowID)
        .and_then(create_description_from_array)
        .map(|window_list| {
            window_list
                .into_iter()
                .filter_map(|window| {
                    use core_foundation::number::CFNumber;

                    let pid = window
                        .find(&pid_key)
                        .and_then(|pid| pid.downcast::<CFNumber>())?
                        .to_i32()? as u32;
                    let title = window
                        .find(&name_key)
                        .and_then(|title| title.downcast::<CFString>())
                        .map(|s| s.to_string().trim().to_string())
                        .unwrap_or_default();

                    Some(WindowInfo { pid, title })
                })
                .collect::<Vec<WindowInfo>>()
        })
    else {
        log::error!(
            "Failed to enumerate windows on macOS. Ensure the app has Screen Recording permission."
        );
        return Vec::new();
    };

    window_list
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn enumerate_windows() -> Vec<WindowInfo> {
    Vec::new()
}

fn window_titles_by_pid() -> HashMap<u32, Vec<String>> {
    let mut window_titles = HashMap::new();

    for window in enumerate_windows() {
        if window.title.is_empty() {
            continue;
        }

        window_titles
            .entry(window.pid)
            .or_insert_with(Vec::new)
            .push(window.title);
    }

    window_titles
}

fn find_matching_process_executable_path(exe_path: &str, window_title: &str) -> Option<String> {
    let normalized = exe_path.trim().to_lowercase();

    if normalized.is_empty() {
        return None;
    }

    let mut system = System::new_all();
    let _ = system.refresh_processes(ProcessesToUpdate::All, true);
    let window_titles = window_titles_by_pid();

    for process in system.processes().values() {
        if let Some(path) = process.exe() {
            if path.to_string_lossy().to_lowercase() == normalized
                && has_matching_window_title(
                    window_titles
                        .get(&process.pid().as_u32())
                        .map(Vec::as_slice)
                        .unwrap_or(&[]),
                    window_title,
                )
            {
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
    let window_titles = window_titles_by_pid();

    system
        .processes()
        .values()
        .filter_map(|process| {
            let process_name = process.name().to_string_lossy().to_string();
            let pid = process.pid().as_u32();
            let process_window_titles = window_titles.get(&pid).map(Vec::as_slice).unwrap_or(&[]);

            if !matches_process_search(&process_name, process_window_titles, &normalized) {
                return None;
            }

            process.exe().map(|path| ProcessSearchItem {
                pid,
                process_name,
                executable_path: path.to_string_lossy().to_string(),
                window_titles: process_window_titles.to_vec(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::matches_process_search;

    #[test]
    fn matches_process_name_case_insensitively() {
        assert!(matches_process_search("Code.exe", &[], "code"));
    }

    #[test]
    fn matches_window_title_case_insensitively() {
        assert!(matches_process_search(
            "terminal",
            &[String::from("My Project - Visual Studio Code")],
            "visual studio",
        ));
    }

    #[test]
    fn does_not_match_when_neither_process_name_nor_window_title_match() {
        assert!(!matches_process_search(
            "terminal",
            &[String::from("My Project - Visual Studio Code")],
            "slack",
        ));
    }
}

#[tauri::command]
#[allow(non_snake_case)]
fn detect_auto_punch_action(exe_path: &str, window_title: &str) -> AutoPunchDecision {
    let matched = find_matching_process_executable_path(exe_path, window_title);

    if matched.is_some() {
        AutoPunchDecision {
            action: "start".to_string(),
            process_name: matched,
        }
    } else {
        AutoPunchDecision {
            action: "stop".to_string(),
            process_name: None,
        }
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

#[tauri::command]
async fn export_csv(content: String, default_name: String) -> Result<(), String> {
    let handle = rfd::AsyncFileDialog::new()
        .add_filter("CSV", &["csv"])
        .set_file_name(&default_name)
        .save_file()
        .await;

    if let Some(path) = handle {
        std::fs::write(path.path(), content.as_bytes()).map_err(|e| e.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn open_log_directory(app: tauri::AppHandle) -> Result<(), String> {
    let identifier = app.config().identifier.clone();

    #[cfg(target_os = "windows")]
    let log_dir = app
        .path()
        .resolve("", tauri::path::BaseDirectory::LocalData)
        .map_err(|e| e.to_string())?
        .join(identifier)
        .join("logs");

    #[cfg(target_os = "macos")]
    let log_dir = app
        .path()
        .resolve("", tauri::path::BaseDirectory::Home)
        .map_err(|e| e.to_string())?
        .join("Library")
        .join("Logs")
        .join(identifier);

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let log_dir = app
        .path()
        .resolve("", tauri::path::BaseDirectory::AppLog)
        .map_err(|e| e.to_string())?;

    fs::create_dir_all(&log_dir).map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(&log_dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&log_dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        return Err("Opening log directory is not supported on this OS.".to_string());
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(tauri_plugin_log::log::LevelFilter::Info)
                .target(tauri_plugin_log::Target::new(
                    tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("logs".to_string()),
                    },
                ))
                .target(tauri_plugin_log::Target::new(
                    tauri_plugin_log::TargetKind::Stdout,
                ))
                .build(),
        )
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            detect_auto_punch_action,
            search_processes,
            open_log_directory,
            export_csv
        ])
        .setup(|app| {
            log::info!(
                "Database path: {:?}",
                app.path()
                    .resolve("", tauri::path::BaseDirectory::AppConfig)
            );

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
