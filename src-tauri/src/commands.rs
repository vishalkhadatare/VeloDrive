use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;

use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::db::Database;
use crate::deleter;
use crate::drives;
use crate::models::{
    AppSettings, CleanupHistoryRecord, CustomScanConfig, DeletionRequest, DeletionResult,
    DriveInfo, FileEntry, FilePreviewResult, FolderContents, FolderTreeNode,
    PermissionCheckResult, QuickScanConfig, RecycleBinStats, ScanResultPayload, ScanSummary,
    TempCandidate,
};
use crate::safety::{classify_category, is_protected_path, is_reparse_or_symlink};
use crate::scanner::{collect_temp_candidates, quick_to_custom, run_scan_blocking, ScanControl};

pub struct AppState {
    pub db: Arc<Database>,
    pub active_scans: Arc<Mutex<HashMap<String, Arc<ScanControl>>>>,
}

#[tauri::command]
pub fn get_drives() -> Vec<DriveInfo> {
    drives::list_drives()
}

#[tauri::command]
pub fn get_default_locations() -> Vec<String> {
    drives::get_default_locations()
}

#[tauri::command]
pub fn check_permissions(paths: Vec<String>) -> Vec<PermissionCheckResult> {
    drives::check_permissions(&paths)
}

#[tauri::command]
pub fn is_elevated() -> bool {
    drives::is_process_elevated()
}

#[tauri::command]
pub fn request_elevation() -> Result<bool, String> {
    drives::request_uac_elevation()
}

fn spawn_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: String,
    config: CustomScanConfig,
) -> Result<String, String> {
    let scan_id = Uuid::new_v4().to_string();
    let control = Arc::new(ScanControl::new());

    {
        let mut scans = state.active_scans.lock().map_err(|e| e.to_string())?;
        scans.insert(scan_id.clone(), control.clone());
    }

    let db = state.db.clone();
    let active_scans = state.active_scans.clone();
    let sid = scan_id.clone();
    let settings = db.get_settings().unwrap_or_default();

    std::thread::spawn(move || {
        let result = run_scan_blocking(
            sid.clone(),
            mode,
            config,
            settings.hash_partial_threshold_bytes,
            control,
            Some(&db),
            |progress| {
                let _ = app.emit("scan-progress", progress);
            },
        );

        let _ = db.save_scan_result(&result);

        let _ = app.emit(
            "scan-progress",
            crate::models::ScanProgressEvent {
                scan_id: sid.clone(),
                status: result.summary.status.clone(),
                phase: if result.summary.status == "cancelled" {
                    "Cancelled".to_string()
                } else {
                    "Completed".to_string()
                },
                progress_percent: if result.summary.status == "cancelled" {
                    0.0
                } else {
                    100.0
                },
                files_scanned: result.summary.files_scanned,
                folders_scanned: result.summary.folders_scanned,
                bytes_analyzed: result.summary.total_bytes_analyzed,
                current_folder: String::new(),
                current_file: String::new(),
                speed_files_per_sec: 0.0,
                eta_seconds: Some(0),
                permission_errors: result.summary.permission_errors_count as u64,
                skipped_files: result.summary.skipped_files_count,
            },
        );

        if let Ok(mut scans) = active_scans.lock() {
            scans.remove(&sid);
        }

        let _ = app.emit("scan-complete", result);
    });

    Ok(scan_id)
}

#[tauri::command]
pub fn start_quick_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    config: QuickScanConfig,
) -> Result<String, String> {
    spawn_scan(app, state, "quick".to_string(), quick_to_custom(config))
}

#[tauri::command]
pub fn start_deep_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    config: CustomScanConfig,
) -> Result<String, String> {
    spawn_scan(app, state, "deep".to_string(), config)
}

#[tauri::command]
pub fn start_custom_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    config: CustomScanConfig,
) -> Result<String, String> {
    spawn_scan(app, state, "custom".to_string(), config)
}

#[tauri::command]
pub fn pause_scan(state: State<'_, AppState>, scan_id: String) -> Result<(), String> {
    let scans = state.active_scans.lock().map_err(|e| e.to_string())?;
    if let Some(ctrl) = scans.get(&scan_id) {
        ctrl.pause();
    }
    Ok(())
}

#[tauri::command]
pub fn resume_scan(state: State<'_, AppState>, scan_id: String) -> Result<(), String> {
    let scans = state.active_scans.lock().map_err(|e| e.to_string())?;
    if let Some(ctrl) = scans.get(&scan_id) {
        ctrl.resume();
    }
    Ok(())
}

#[tauri::command]
pub fn cancel_scan(state: State<'_, AppState>, scan_id: String) -> Result<(), String> {
    let scans = state.active_scans.lock().map_err(|e| e.to_string())?;
    if let Some(ctrl) = scans.get(&scan_id) {
        ctrl.cancel();
    }
    Ok(())
}

#[tauri::command]
pub fn get_latest_scan_result(state: State<'_, AppState>) -> Result<Option<ScanResultPayload>, String> {
    state.db.get_latest_scan_result()
}

#[tauri::command]
pub fn get_scan_result_by_id(
    state: State<'_, AppState>,
    scan_id: String,
) -> Result<Option<ScanResultPayload>, String> {
    state.db.get_scan_result_by_id(&scan_id)
}

#[tauri::command]
pub fn get_scan_history(state: State<'_, AppState>) -> Result<Vec<ScanSummary>, String> {
    state.db.get_scan_history()
}

#[tauri::command]
pub fn delete_scan_history(state: State<'_, AppState>, scan_id: String) -> Result<(), String> {
    state.db.delete_scan_history(&scan_id)
}

#[tauri::command]
pub fn get_folder_contents(
    state: State<'_, AppState>,
    path: String,
    scan_id: Option<String>,
) -> Result<FolderContents, String> {
    let dir_path = Path::new(&path);
    if !dir_path.exists() || !dir_path.is_dir() {
        return Err("Directory does not exist or is inaccessible".to_string());
    }

    let indexed = match scan_id {
        Some(ref sid) => state.db.get_indexed_folder_stats(sid, &path),
        None => HashMap::new(),
    };

    let rd = fs::read_dir(dir_path).map_err(|e| e.to_string())?;
    let mut folders = Vec::new();
    let mut files = Vec::new();

    for entry in rd.flatten() {
        let p = entry.path();
        if is_reparse_or_symlink(&p) {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        let p_str = p.to_string_lossy().to_string();
        let name = entry.file_name().to_string_lossy().to_string();

        if meta.is_dir() {
            let stat = indexed.get(&p_str.to_lowercase());
            let has_children = fs::read_dir(&p)
                .map(|mut r| r.next().is_some())
                .unwrap_or(false);
            folders.push(FolderTreeNode {
                path: p_str,
                name,
                size_bytes: stat.map(|s| s.size_bytes).unwrap_or(0),
                file_count: stat.map(|s| s.file_count).unwrap_or(0),
                has_children,
            });
        } else if meta.is_file() {
            let ext = p
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase();
            let category = classify_category(&ext, &p_str.to_lowercase()).to_string();
            let modified_at = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let accessed_at = meta
                .accessed()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64);

            files.push(FileEntry {
                id: None,
                path: p_str,
                name,
                parent_dir: path.clone(),
                extension: ext,
                category,
                size_bytes: meta.len(),
                modified_at,
                accessed_at,
                access_reliable: false,
                is_protected: is_protected_path(&p),
                hash: None,
            });
        }
    }

    let parent_path = dir_path.parent().map(|p| p.to_string_lossy().to_string());

    Ok(FolderContents {
        current_path: path,
        parent_path,
        folders,
        files,
    })
}

#[tauri::command]
pub fn get_temp_candidates() -> Vec<TempCandidate> {
    collect_temp_candidates(500)
}

#[tauri::command]
pub fn get_recycle_bin_stats() -> RecycleBinStats {
    deleter::get_recycle_bin_stats()
}

#[tauri::command]
pub fn empty_recycle_bin(state: State<'_, AppState>) -> DeletionResult {
    deleter::empty_recycle_bin(Some(&state.db))
}

#[tauri::command]
pub fn delete_files(state: State<'_, AppState>, request: DeletionRequest) -> DeletionResult {
    deleter::delete_files(&request, Some(&state.db))
}

#[tauri::command]
pub fn get_cleanup_history(state: State<'_, AppState>) -> Result<Vec<CleanupHistoryRecord>, String> {
    state.db.get_cleanup_history()
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings()
}

#[tauri::command]
pub fn save_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    state.db.save_settings(&settings)
}

#[tauri::command]
pub fn get_file_preview(path: String) -> Result<FilePreviewResult, String> {
    let p = Path::new(&path);
    let meta = fs::symlink_metadata(p).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("Not a regular file".to_string());
    }
    let size_bytes = meta.len();

    let mut file = fs::File::open(p).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; 8192];
    let n = file.read(&mut buf).map_err(|e| e.to_string())?;
    let slice = &buf[..n];

    let is_binary = slice.contains(&0);
    if is_binary {
        return Ok(FilePreviewResult {
            kind: "binary".to_string(),
            content: format!(
                "Binary file ({} bytes). Use 'Open Folder' to inspect this file safely in Windows Explorer.",
                size_bytes
            ),
            size_bytes,
        });
    }

    let text = String::from_utf8_lossy(slice).to_string();
    Ok(FilePreviewResult {
        kind: "text".to_string(),
        content: text,
        size_bytes,
    })
}

