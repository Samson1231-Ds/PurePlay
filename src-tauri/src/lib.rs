mod library;
mod mcp;
mod mpv;
mod paths;
mod plugins;
mod settings;
mod userdata;

use serde_json::Value;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, WebviewWindowBuilder};

static QUITTING: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
fn trim_process_memory() {
    extern "system" {
        fn GetCurrentProcess() -> *mut std::ffi::c_void;
        fn SetProcessWorkingSetSize(h: *mut std::ffi::c_void, min: usize, max: usize) -> i32;
    }
    unsafe {
        let h = GetCurrentProcess();
        let _ = SetProcessWorkingSetSize(h, usize::MAX, usize::MAX);
    }
}

#[cfg(not(windows))]
fn trim_process_memory() {}

fn show_or_recreate_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        return;
    }
    if let Some(cfg) = app.config().app.windows.first() {
        if let Ok(builder) = WebviewWindowBuilder::from_config(app, cfg) {
            if let Ok(win) = builder.build() {
                let _ = win.set_focus();
            }
        }
    }
}

#[tauri::command]
fn get_settings() -> settings::Settings {
    settings::get_settings()
}

#[tauri::command]
fn update_settings(patch: settings::SettingsPatch) -> settings::Settings {
    let next = settings::update_settings(patch);
    mpv::apply_audio_settings(&next);
    next
}

#[tauri::command]
fn get_library() -> library::Library {
    library::load_library()
}

#[tauri::command]
fn scan_library(folders: Option<Vec<String>>, full: Option<bool>) -> library::Library {
    let target = match folders {
        Some(f) => {
            settings::update_settings(settings::SettingsPatch {
                folders: Some(f.clone()),
                ..Default::default()
            });
            f
        }
        None => settings::get_settings().folders,
    };
    library::scan_folders(target, full.unwrap_or(false))
}

#[tauri::command]
fn pick_folder() -> Option<String> {
    rfd::FileDialog::new()
        .set_title("Select your local Music folder")
        .pick_folder()
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn get_colors() -> HashMap<String, Value> {
    library::load_colors()
}

#[tauri::command]
fn save_colors(colors: HashMap<String, Value>) -> HashMap<String, Value> {
    library::save_colors(colors)
}

#[tauri::command]
fn get_cache_stats() -> library::CacheStats {
    library::get_cache_stats()
}

#[tauri::command]
fn clear_cache() -> library::Library {
    library::clear_cache_and_rescan()
}

#[tauri::command]
fn get_lyrics(lrc_path: String, file_path: Option<String>) -> Vec<library::LyricLine> {
    library::parse_lrc_file(&lrc_path, file_path.as_deref().unwrap_or(""))
}

#[tauri::command]
fn get_userdata() -> userdata::UserData {
    userdata::load_userdata()
}

#[tauri::command]
fn toggle_like(track_id: String, liked: Option<bool>) -> userdata::UserData {
    userdata::toggle_like(&track_id, liked)
}

#[tauri::command]
fn create_playlist(name: String, track_ids: Vec<String>) -> userdata::UserData {
    userdata::create_playlist(&name, track_ids)
}

#[tauri::command]
fn update_playlist(
    id: String,
    name: Option<String>,
    add_track_id: Option<String>,
    remove_track_id: Option<String>,
) -> userdata::UserData {
    userdata::update_playlist(&id, name, add_track_id, remove_track_id)
}

#[tauri::command]
fn delete_playlist(id: String) -> userdata::UserData {
    userdata::delete_playlist(&id)
}

#[tauri::command]
fn player_status() -> mpv::PlayerStatus {
    mpv::get_status()
}

#[tauri::command]
fn player_play(file_path: String) {
    mpv::play_file(&file_path);
}

#[tauri::command]
fn player_set_queue(
    items: Vec<mpv::QueueItem>,
    index: usize,
    repeat: String,
    shuffle: bool,
) {
    mpv::set_queue(items, index, repeat, shuffle);
}

#[tauri::command]
fn player_get_queue() -> mpv::QueueSnapshot {
    mpv::get_queue()
}

#[tauri::command]
fn player_pause(paused: bool) {
    mpv::set_paused(paused);
}

#[tauri::command]
fn player_seek(seconds: f64) {
    mpv::seek_to(seconds);
}

#[tauri::command]
fn player_volume(volume: u8) -> u8 {
    settings::update_settings(settings::SettingsPatch {
        volume: Some(f64::from(volume)),
        ..Default::default()
    });
    mpv::set_volume(volume);
    volume
}

#[tauri::command]
fn get_plugins() -> Value {
    plugins::get_plugins_payload()
}

#[tauri::command]
fn toggle_plugin(id: String, enabled: bool) -> Value {
    plugins::toggle_plugin(&id, enabled)
}

#[tauri::command]
fn set_music_source(id: String) -> Value {
    plugins::set_music_source(&id)
}

#[tauri::command]
fn remove_plugin(id: String) -> Value {
    plugins::remove_plugin(&id)
}

#[tauri::command]
fn open_plugins_folder() {
    plugins::open_plugins_folder();
}

#[tauri::command]
fn install_plugin(input: String) -> Value {
    plugins::install_plugin(&input)
}

#[tauri::command]
fn call_plugin(plugin_id: String, fn_name: String, args: Option<Value>) -> Value {
    plugins::call_plugin(&plugin_id, &fn_name, args.unwrap_or_else(|| serde_json::json!({})))
}

#[tauri::command]
fn get_mcp() -> mcp::McpConfig {
    mcp::load_mcp()
}

#[tauri::command]
fn update_mcp(patch: mcp::McpPatch) -> mcp::McpConfig {
    mcp::apply_mcp(patch)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle().clone();
            mpv::start_mpv(handle);
            std::thread::spawn(|| {
                let folders = settings::get_settings().folders;
                library::scan_folders(folders, false);
            });

            let show_i = MenuItem::with_id(app, "show", "Show PurePlay", true, None::<&str>)?;
            let pp_i = MenuItem::with_id(app, "play_pause", "Play / Pause", true, None::<&str>)?;
            let next_i = MenuItem::with_id(app, "next", "Next Track", true, None::<&str>)?;
            let prev_i = MenuItem::with_id(app, "prev", "Previous Track", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit PurePlay", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &pp_i, &next_i, &prev_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::with_id("pureplay-tray")
                .menu(&menu)
                .tooltip("PurePlay — Background Audio")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_or_recreate_main_window(app),
                    "play_pause" => mpv::toggle_pause(),
                    "next" => {
                        let _ = mpv::play_next(Some(app));
                    }
                    "prev" => {
                        let _ = mpv::play_prev(Some(app));
                    }
                    "quit" => {
                        QUITTING.store(true, Ordering::Relaxed);
                        mpv::shutdown();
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
                        show_or_recreate_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app)?;

            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            get_library,
            scan_library,
            pick_folder,
            get_colors,
            save_colors,
            get_cache_stats,
            clear_cache,
            get_lyrics,
            get_userdata,
            toggle_like,
            create_playlist,
            update_playlist,
            delete_playlist,
            player_status,
            player_play,
            player_set_queue,
            player_get_queue,
            player_pause,
            player_seek,
            player_volume,
            get_plugins,
            toggle_plugin,
            set_music_source,
            remove_plugin,
            open_plugins_folder,
            install_plugin,
            call_plugin,
            get_mcp,
            update_mcp,
        ])
        .build(tauri::generate_context!())
        .expect("error while building PurePlay Tauri")
        .run(|_app, event| {
            match event {
                RunEvent::WindowEvent {
                    event: tauri::WindowEvent::Destroyed,
                    ..
                } => {
                    trim_process_memory();
                }
                RunEvent::ExitRequested { api, .. } => {
                    if !QUITTING.load(Ordering::Relaxed) {
                        // Keep mpv + tray alive with WebView destroyed (~minimal RAM)
                        api.prevent_exit();
                        trim_process_memory();
                    } else {
                        mpv::shutdown();
                    }
                }
                _ => {}
            }
        });
}
