use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::{
    menu::{Menu, MenuItem},
    path::BaseDirectory,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};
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

fn process_has_matching_window_title(pid: Pid, window_title: &str) -> bool {
    let normalized = window_title.trim().to_lowercase();

    if normalized.is_empty() {
        return true;
    }

    process_window_titles(pid)
        .into_iter()
        .any(|title| title.to_lowercase().contains(&normalized))
}

#[cfg(target_os = "windows")]
fn process_window_titles(pid: Pid) -> Vec<String> {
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

    struct WindowSearch {
        pid: u32,
        titles: Vec<String>,
    }

    unsafe extern "system" fn collect_window_titles(hwnd: Hwnd, l_param: LParam) -> Bool {
        // SAFETY: `l_param` is created from `&mut WindowSearch` immediately before calling
        // `EnumWindows`, and the callback is only invoked during that synchronous call.
        let search = unsafe { &mut *(l_param as *mut WindowSearch) };
        let mut process_id = 0;

        unsafe {
            GetWindowThreadProcessId(hwnd, &mut process_id);
        }

        if process_id != search.pid || unsafe { IsWindowVisible(hwnd) } == 0 {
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
                search.titles.push(title);
            }
        }

        1
    }

    let mut search = WindowSearch {
        pid: pid.as_u32(),
        titles: Vec::new(),
    };

    unsafe {
        let _ = EnumWindows(
            Some(collect_window_titles),
            &mut search as *mut WindowSearch as LParam,
        );
    }

    search.titles
}

#[cfg(target_os = "macos")]
fn process_window_titles(pid: Pid) -> Vec<String> {
    use std::process::Command;

    let output = match Command::new("osascript")
        .arg("-e")
        .arg(
            r#"on run argv
set targetPid to item 1 of argv as integer
tell application "System Events"
set windowNames to {}
repeat with matchingProcess in (every process whose unix id is targetPid)
    try
        set windowNames to windowNames & (name of every window of matchingProcess)
    end try
end repeat
set AppleScript's text item delimiters to linefeed
return windowNames as text
end tell
end run"#,
        )
        .arg(pid.as_u32().to_string())
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return Vec::new(),
    };

    String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::trim)
        .filter(|title| !title.is_empty())
        .map(ToString::to_string)
        .collect()
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn process_window_titles(_pid: Pid) -> Vec<String> {
    Vec::new()
}

fn find_matching_process_executable_path(exe_path: &str, window_title: &str) -> Option<String> {
    let normalized = exe_path.trim().to_lowercase();

    if normalized.is_empty() {
        return None;
    }

    let mut system = System::new_all();
    let _ = system.refresh_processes(ProcessesToUpdate::All, true);

    for process in system.processes().values() {
        if let Some(path) = process.exe() {
            if path.to_string_lossy().to_lowercase() == normalized
                && process_has_matching_window_title(process.pid(), window_title)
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

    system
        .processes()
        .values()
        .filter_map(|process| {
            let process_name = process.name().to_string_lossy().to_string();
            if process_name.to_lowercase().contains(&normalized) {
                let window_titles = process_window_titles(process.pid());

                process.exe().map(|path| ProcessSearchItem {
                    pid: process.pid().as_u32(),
                    process_name,
                    executable_path: path.to_string_lossy().to_string(),
                    window_titles,
                })
            } else {
                None
            }
        })
        .collect()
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

            let show = MenuItem::with_id(app, "show", "表示", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "終了", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
