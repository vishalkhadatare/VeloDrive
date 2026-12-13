pub mod commands;
pub mod db;
pub mod deleter;
pub mod drives;
pub mod hasher;
pub mod models;
pub mod safety;
pub mod scanner;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use tauri::Manager;

use crate::commands::AppState;
use crate::db::Database;

fn resolve_db_path(app: &tauri::App) -> PathBuf {
    if let Ok(custom) = std::env::var("STORAGEX_DATA_DIR") {
        let p = PathBuf::from(custom);
        if std::fs::create_dir_all(&p).is_ok() {
            return p.join("storagex.db");
        }
    }
    // Store local SQLite database on D:\StorageXData when D:\ is available so C:\ stays free
    let d_data = PathBuf::from("D:\\StorageXData");
    if PathBuf::from("D:\\").exists() && std::fs::create_dir_all(&d_data).is_ok() {
        return d_data.join("storagex.db");
    }
    if let Ok(local_dir) = app.path().app_local_data_dir() {
        return local_dir.join("storagex.db");
    }
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("StorageX")
        .join("storagex.db")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Keep WebView2 user data on D:\StorageXData\WebView2 when D:\ is available so C:\ stays free
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        let wv2_dir = PathBuf::from("D:\\StorageXData\\WebView2");
        if PathBuf::from("D:\\").exists() && std::fs::create_dir_all(&wv2_dir).is_ok() {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", &wv2_dir);
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let db_path = resolve_db_path(app);
            let database = Database::open(&db_path)
                .expect("Failed to open StorageX local SQLite database");

            app.manage(AppState {
                db: Arc::new(database),
                active_scans: Arc::new(Mutex::new(HashMap::new())),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_drives,
            commands::get_default_locations,
            commands::check_permissions,
            commands::is_elevated,
            commands::request_elevation,
            commands::start_quick_scan,
            commands::start_deep_scan,
            commands::start_custom_scan,
            commands::pause_scan,
            commands::resume_scan,
            commands::cancel_scan,
            commands::get_latest_scan_result,
            commands::get_scan_result_by_id,
            commands::get_scan_history,
            commands::delete_scan_history,
            commands::get_folder_contents,
            commands::get_temp_candidates,
            commands::get_recycle_bin_stats,
            commands::empty_recycle_bin,
            commands::delete_files,
            commands::get_cleanup_history,
            commands::get_settings,
            commands::save_settings,
            commands::get_file_preview,
        ])
        .run(tauri::generate_context!())
        .expect("error while running StorageX");
}
