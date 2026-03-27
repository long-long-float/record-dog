use std::collections::HashMap;

use sysinfo::{ProcessesToUpdate, System};
use tauri::Manager;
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
    pid: u32,
    process_name: String,
    executable_path: String,
    window_titles: Vec<String>,
}

struct WindowInfo {
    pid: u32,
    title: String,
}

#[cfg(target_os = "macos")]
const APPLESCRIPT_RECORD_SEPARATOR: char = '\u{1e}';
#[cfg(target_os = "macos")]
const APPLESCRIPT_FIELD_SEPARATOR: char = '\u{1f}';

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
    use std::process::Command;

    let output = match Command::new("osascript")
        .arg("-e")
        .arg(
            r#"on run argv
set recordSeparator to ASCII character 30
set fieldSeparator to ASCII character 31
tell application "System Events"
set windowRows to {}
repeat with matchingProcess in every process
    set targetPid to unix id of matchingProcess
    try
        repeat with matchingWindow in every window of matchingProcess
            set windowName to name of matchingWindow
            if windowName is not "" then
                set end of windowRows to (targetPid as text) & fieldSeparator & windowName
            end if
        end repeat
    end try
end repeat
set AppleScript's text item delimiters to recordSeparator
return windowRows as text
end tell
end run"#,
        )
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return Vec::new(),
    };

    String::from_utf8_lossy(&output.stdout)
        .split(APPLESCRIPT_RECORD_SEPARATOR)
        .filter_map(|row| {
            let (pid, title) = row.split_once(APPLESCRIPT_FIELD_SEPARATOR)?;
            let title = title.trim();

            if title.is_empty() {
                return None;
            }

            Some(WindowInfo {
                pid: pid.trim().parse().ok()?,
                title: title.to_string(),
            })
        })
        .collect()
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn enumerate_windows() -> Vec<WindowInfo> {
    Vec::new()
}

fn window_titles_by_pid() -> HashMap<u32, Vec<String>> {
    let mut window_titles = HashMap::new();

    for window in enumerate_windows() {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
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
            println!(
                "Database path: {:?}",
                app.path()
                    .resolve("", tauri::path::BaseDirectory::AppConfig)
            );

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
