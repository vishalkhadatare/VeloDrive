use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub usage_percent: f64,
    pub is_removable: bool,
    pub is_read_only: bool,
    pub accessible: bool,
    pub access_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub id: Option<i64>,
    pub path: String,
    pub name: String,
    pub parent_dir: String,
    pub extension: String,
    pub category: String,
    pub size_bytes: u64,
    pub modified_at: i64,
    pub accessed_at: Option<i64>,
    pub access_reliable: bool,
    pub is_protected: bool,
    pub hash: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderStat {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub folder_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryStat {
    pub category: String,
    pub label: String,
    pub size_bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateFileItem {
    pub path: String,
    pub name: String,
    pub parent_dir: String,
    pub size_bytes: u64,
    pub category: String,
    pub modified_at: i64,
    pub is_protected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub size_bytes: u64,
    pub copy_count: usize,
    pub recoverable_bytes: u64,
    pub category: String,
    pub files: Vec<DuplicateFileItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanErrorItem {
    pub path: String,
    pub reason: String,
    pub is_permission_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressEvent {
    pub scan_id: String,
    pub status: String,
    pub phase: String,
    pub progress_percent: f64,
    pub files_scanned: u64,
    pub folders_scanned: u64,
    pub bytes_analyzed: u64,
    pub current_folder: String,
    pub current_file: String,
    pub speed_files_per_sec: f64,
    pub eta_seconds: Option<u64>,
    pub permission_errors: u64,
    pub skipped_files: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TempCandidate {
    pub path: String,
    pub name: String,
    pub parent_dir: String,
    pub size_bytes: u64,
    pub modified_at: i64,
    pub source_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub scan_id: String,
    pub mode: String,
    pub started_at: i64,
    pub finished_at: i64,
    pub duration_ms: u64,
    pub targets: Vec<String>,
    pub files_scanned: u64,
    pub folders_scanned: u64,
    pub total_bytes_analyzed: u64,
    pub duplicate_groups_count: usize,
    pub duplicate_files_count: usize,
    pub duplicate_recoverable_bytes: u64,
    pub large_files_count: usize,
    pub old_files_count: usize,
    pub temp_files_count: usize,
    pub temp_bytes: u64,
    pub potentially_recoverable_bytes: u64,
    pub permission_errors_count: usize,
    pub skipped_files_count: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveScanStat {
    pub drive: String,
    pub files_scanned: u64,
    pub folders_scanned: u64,
    pub bytes_analyzed: u64,
    pub large_files_count: usize,
    pub duplicate_files_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResultPayload {
    pub summary: ScanSummary,
    pub categories: Vec<CategoryStat>,
    pub largest_folders: Vec<FolderStat>,
    pub duplicate_groups: Vec<DuplicateGroup>,
    pub large_files: Vec<FileEntry>,
    pub old_files: Vec<FileEntry>,
    pub temp_candidates: Vec<TempCandidate>,
    pub errors: Vec<ScanErrorItem>,
    #[serde(default)]
    pub drive_stats: Vec<DriveScanStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderTreeNode {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub has_children: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderContents {
    pub current_path: String,
    pub parent_path: Option<String>,
    pub folders: Vec<FolderTreeNode>,
    pub files: Vec<FileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletionRequest {
    pub paths: Vec<String>,
    pub permanent: bool,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletionItemResult {
    pub path: String,
    pub size_bytes: u64,
    pub success: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletionResult {
    pub total_requested: usize,
    pub succeeded_count: usize,
    pub failed_count: usize,
    pub reclaimed_bytes: u64,
    pub permanent: bool,
    pub results: Vec<DeletionItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupHistoryRecord {
    pub id: i64,
    pub executed_at: i64,
    pub source: String,
    pub permanent: bool,
    pub files_deleted: usize,
    pub files_failed: usize,
    pub reclaimed_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub default_scan_locations: Vec<String>,
    pub excluded_folders: Vec<String>,
    pub max_concurrency: usize,
    pub min_duplicate_size_bytes: u64,
    pub hash_partial_threshold_bytes: u64,
    pub large_file_threshold_bytes: u64,
    pub old_file_days_threshold: u64,
    pub confirm_before_recycle: bool,
    pub double_confirm_permanent: bool,
    pub onboarding_completed: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            default_scan_locations: Vec::new(),
            excluded_folders: vec![
                "C:\\Windows".to_string(),
                "C:\\Program Files".to_string(),
                "C:\\Program Files (x86)".to_string(),
                "C:\\ProgramData\\Microsoft".to_string(),
                "C:\\$Recycle.Bin".to_string(),
                "C:\\System Volume Information".to_string(),
                "D:\\$Recycle.Bin".to_string(),
                "D:\\System Volume Information".to_string(),
            ],
            max_concurrency: 4,
            min_duplicate_size_bytes: 1024,
            hash_partial_threshold_bytes: 65_536,
            large_file_threshold_bytes: 100 * 1024 * 1024,
            old_file_days_threshold: 90,
            confirm_before_recycle: true,
            double_confirm_permanent: true,
            onboarding_completed: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionCheckResult {
    pub path: String,
    pub readable: bool,
    pub writable: bool,
    pub error: Option<String>,
    pub is_elevated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickScanConfig {
    pub targets: Vec<String>,
    pub exclusions: Vec<String>,
    pub max_concurrency: usize,
    pub large_file_threshold_bytes: u64,
    pub min_duplicate_size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomScanConfig {
    pub targets: Vec<String>,
    pub categories: Vec<String>,
    pub min_file_size_bytes: u64,
    pub large_file_threshold_bytes: u64,
    pub old_file_days_threshold: u64,
    pub min_duplicate_size_bytes: u64,
    pub exclusions: Vec<String>,
    pub max_concurrency: usize,
    pub compute_duplicates: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecycleBinStats {
    pub item_count: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilePreviewResult {
    pub kind: String,
    pub content: String,
    pub size_bytes: u64,
}

