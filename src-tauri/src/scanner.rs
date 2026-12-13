use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rayon::prelude::*;
use tokio::sync::Notify;

use crate::db::Database;
use crate::hasher::{
    compute_full_hash_controllable_with_buf, compute_head_hash_4k, compute_partial_hash,
    FULL_HASH_BUF,
};
use crate::models::{
    CategoryStat, CustomScanConfig, DriveScanStat, DuplicateFileItem, DuplicateGroup, FileEntry,
    FolderStat, QuickScanConfig, ScanErrorItem, ScanProgressEvent, ScanResultPayload, ScanSummary,
    TempCandidate,
};

#[allow(clippy::too_many_arguments)]
fn find_duplicates_controllable<F>(
    files: &[FileEntry],
    min_size_bytes: u64,
    partial_threshold: u64,
    max_threads: usize,
    db: Option<&Database>,
    cancel_flag: &AtomicBool,
    pause_flag: &AtomicBool,
    on_hash_progress: F,
) -> Vec<DuplicateGroup>
where
    F: Fn(&str, usize, usize) + Sync,
{
    let mut by_size: HashMap<u64, Vec<&FileEntry>> = HashMap::new();
    for f in files {
        if !f.is_protected && f.size_bytes >= min_size_bytes {
            by_size.entry(f.size_bytes).or_default().push(f);
        }
    }

    let candidate_buckets: Vec<(u64, Vec<&FileEntry>)> = by_size
        .into_iter()
        .filter(|(_, list)| list.len() >= 2)
        .collect();

    if candidate_buckets.is_empty() {
        return Vec::new();
    }

    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(max_threads.clamp(1, 16))
        .build()
        .ok();

    let cached_map = db.map(|database| database.load_all_cached_hashes());
    let mut cached_or_computed: Vec<(String, &FileEntry)> = Vec::new();

    // Fast path: if all files in a size bucket are already cached with matching size+mtime, skip all disk I/O
    let effective_partial_threshold = partial_threshold.min(16_384);
    let mut partial_candidates: Vec<&FileEntry> = Vec::new();
    let mut needs_full_hash: Vec<&FileEntry> = Vec::new();

    for (size, bucket) in candidate_buckets {
        if let Some(ref map) = cached_map {
            let all_cached = bucket.iter().all(|entry| {
                map.get(&entry.path)
                    .map(|(sz, mtime, _)| *sz == entry.size_bytes && *mtime == entry.modified_at)
                    .unwrap_or(false)
            });
            if all_cached {
                for entry in bucket {
                    if let Some((_, _, h)) = map.get(&entry.path) {
                        cached_or_computed.push((h.clone(), entry));
                    }
                }
                continue;
            }
        }
        if size > effective_partial_threshold {
            partial_candidates.extend(bucket);
        } else {
            needs_full_hash.extend(bucket);
        }
    }

    // Stage 2A: Fast 4 KB head-only sieve (single sequential sector read, 0 seeks, drops >90% false positives)
    let mut mid_tail_candidates: Vec<&FileEntry> = Vec::new();
    if !partial_candidates.is_empty() && !cancel_flag.load(Ordering::Relaxed) {
        let total_head = partial_candidates.len();
        let head_done = AtomicUsize::new(0);
        if let Some(first) = partial_candidates.first() {
            on_hash_progress(&first.name, 0, total_head);
        }
        let compute_heads = || -> Vec<Option<(u64, [u8; 32], &FileEntry)>> {
            partial_candidates
                .par_iter()
                .map(|entry| {
                    while pause_flag.load(Ordering::Relaxed) && !cancel_flag.load(Ordering::Relaxed)
                    {
                        std::thread::sleep(Duration::from_millis(60));
                    }
                    if cancel_flag.load(Ordering::Relaxed) {
                        return None;
                    }
                    let res = compute_head_hash_4k(Path::new(&entry.path))
                        .ok()
                        .map(|hh| (entry.size_bytes, hh, *entry));
                    let done = head_done.fetch_add(1, Ordering::Relaxed) + 1;
                    if !pause_flag.load(Ordering::Relaxed)
                        && !cancel_flag.load(Ordering::Relaxed)
                        && (done % 256 == 0 || done == total_head)
                    {
                        on_hash_progress(&entry.name, done, total_head);
                    }
                    res
                })
                .collect()
        };
        let head_results = match pool {
            Some(ref p) => p.install(compute_heads),
            None => compute_heads(),
        };

        let mut by_head: HashMap<(u64, [u8; 32]), Vec<&FileEntry>> = HashMap::new();
        for item in head_results.into_iter().flatten() {
            by_head.entry((item.0, item.1)).or_default().push(item.2);
        }

        for ((size, _), list) in by_head {
            if list.len() >= 2 {
                if size > 128 * 1024 {
                    mid_tail_candidates.extend(list);
                } else {
                    needs_full_hash.extend(list);
                }
            }
        }
    }

    // Stage 2B: Head+Mid+Tail check for >128 KB candidates sharing identical 4 KB header
    if !mid_tail_candidates.is_empty() && !cancel_flag.load(Ordering::Relaxed) {
        let compute_partials = || -> Vec<Option<(u64, String, &FileEntry)>> {
            mid_tail_candidates
                .par_iter()
                .map(|entry| {
                    while pause_flag.load(Ordering::Relaxed) && !cancel_flag.load(Ordering::Relaxed)
                    {
                        std::thread::sleep(Duration::from_millis(60));
                    }
                    if cancel_flag.load(Ordering::Relaxed) {
                        return None;
                    }
                    compute_partial_hash(Path::new(&entry.path), entry.size_bytes)
                        .ok()
                        .map(|ph| (entry.size_bytes, ph, *entry))
                })
                .collect()
        };
        let partial_results = match pool {
            Some(ref p) => p.install(compute_partials),
            None => compute_partials(),
        };

        let mut by_partial: HashMap<(u64, String), Vec<&FileEntry>> = HashMap::new();
        for item in partial_results.into_iter().flatten() {
            by_partial.entry((item.0, item.1)).or_default().push(item.2);
        }

        for (_, list) in by_partial {
            if list.len() >= 2 {
                needs_full_hash.extend(list);
            }
        }
    }

    if (needs_full_hash.is_empty() && cached_or_computed.is_empty()) || cancel_flag.load(Ordering::Relaxed) {
        return Vec::new();
    }

    let mut uncached: Vec<&FileEntry> = Vec::new();
    for entry in needs_full_hash {
        if let Some(ref map) = cached_map {
            if let Some((sz, mtime, h)) = map.get(&entry.path) {
                if *sz == entry.size_bytes && *mtime == entry.modified_at {
                    cached_or_computed.push((h.clone(), entry));
                    continue;
                }
            }
        }
        uncached.push(entry);
    }

    if !uncached.is_empty() && !cancel_flag.load(Ordering::Relaxed) {
        let total_to_hash = uncached.len();
        let done_counter = AtomicUsize::new(0);
        if let Some(first) = uncached.first() {
            on_hash_progress(&first.name, 0, total_to_hash);
        }
        let compute_fulls = || -> Vec<Option<(String, &FileEntry)>> {
            uncached
                .par_iter()
                .map_init(
                    || vec![0u8; FULL_HASH_BUF],
                    |buf, entry| {
                        while pause_flag.load(Ordering::Relaxed)
                            && !cancel_flag.load(Ordering::Relaxed)
                        {
                            std::thread::sleep(Duration::from_millis(60));
                        }
                        if cancel_flag.load(Ordering::Relaxed) {
                            return None;
                        }
                        let res = compute_full_hash_controllable_with_buf(
                            Path::new(&entry.path),
                            buf,
                            cancel_flag,
                            pause_flag,
                        )
                        .ok()
                        .map(|h| (h, *entry));
                        let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
                        if !pause_flag.load(Ordering::Relaxed)
                            && !cancel_flag.load(Ordering::Relaxed)
                            && (done % 64 == 0 || done == total_to_hash)
                        {
                            on_hash_progress(&entry.name, done, total_to_hash);
                        }
                        res
                    },
                )
                .collect()
        };
        let computed = match pool {
            Some(ref p) => p.install(compute_fulls),
            None => compute_fulls(),
        };

        if cancel_flag.load(Ordering::Relaxed) {
            return Vec::new();
        }

        let mut cache_batch: Vec<(String, u64, i64, String)> = Vec::new();
        for (h, entry) in computed.into_iter().flatten() {
            cache_batch.push((
                entry.path.clone(),
                entry.size_bytes,
                entry.modified_at,
                h.clone(),
            ));
            cached_or_computed.push((h, entry));
        }

        if let Some(database) = db {
            let _ = database.put_cached_hashes(&cache_batch);
        }
    }

    let mut groups_map: HashMap<(u64, String), Vec<&FileEntry>> = HashMap::new();
    for (hash, entry) in cached_or_computed {
        groups_map
            .entry((entry.size_bytes, hash))
            .or_default()
            .push(entry);
    }

    let mut groups: Vec<DuplicateGroup> = Vec::new();
    for ((size_bytes, hash), mut entries) in groups_map {
        if entries.len() < 2 {
            continue;
        }
        entries.sort_by(|a, b| a.modified_at.cmp(&b.modified_at).then(a.path.cmp(&b.path)));
        let copy_count = entries.len();
        let recoverable_bytes = size_bytes * (copy_count as u64 - 1);
        let category = entries[0].category.clone();
        let files: Vec<DuplicateFileItem> = entries
            .into_iter()
            .map(|e| DuplicateFileItem {
                path: e.path.clone(),
                name: e.name.clone(),
                parent_dir: e.parent_dir.clone(),
                size_bytes: e.size_bytes,
                category: e.category.clone(),
                modified_at: e.modified_at,
                is_protected: e.is_protected,
            })
            .collect();

        groups.push(DuplicateGroup {
            hash,
            size_bytes,
            copy_count,
            recoverable_bytes,
            category,
            files,
        });
    }

    groups.sort_by(|a, b| b.recoverable_bytes.cmp(&a.recoverable_bytes));
    groups
}

fn extract_drive_root(path: &str) -> String {
    let bytes = path.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' {
        let ch = (bytes[0] as char).to_ascii_uppercase();
        format!("{ch}:\\")
    } else if path.starts_with('/') {
        "/".to_string()
    } else {
        "Other".to_string()
    }
}
use crate::safety::{
    category_label, classify_category, is_excluded_normalized, is_protected_path,
    is_reparse_or_symlink, normalize_exclusions,
};
#[cfg(not(windows))]
use crate::safety::is_metadata_reparse_or_symlink;

fn is_quick_skip_dir(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    let lower = name.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "windows"
            | "windows.old"
            | "winsxs"
            | "program files"
            | "program files (x86)"
            | "programdata"
            | "windowsapps"
            | "wpsystem"
            | "wudownloadcache"
            | "deliveryoptimization"
            | "driverstore"
            | "$recycle.bin"
            | "system volume information"
            | "$sysreset"
            | "$winreagent"
            | "config.msi"
            | "recovery"
            | "storagex"
            | "storagexdata"
            | "node_modules"
            | ".git"
            | ".svn"
            | ".hg"
            | "__pycache__"
            | ".venv"
            | "venv"
            | ".cargo"
            | ".rustup"
            | ".gradle"
            | ".nuget"
            | ".pnpm-store"
            | "pnpm-store"
            | ".npm-cache"
            | "npm-cache"
            | "bower_components"
            | "toolchains"
            | ".vscode"
            | ".vscode-server"
            | "crashdumps"
            | "code cache"
            | "gpucache"
            | "cacheddata"
    ) {
        return true;
    }
    let norm = path.to_string_lossy().to_ascii_lowercase();
    if norm.contains("\\appdata\\local\\packages")
        || norm.contains("\\appdata\\local\\microsoft")
        || norm.contains("\\appdata\\local\\google")
        || norm.contains("\\appdata\\local\\chromium")
        || norm.contains("\\appdata\\local\\jetbrains")
        || norm.contains("\\appdata\\local\\temp")
        || norm.ends_with("\\pub\\cache")
    {
        return true;
    }
    false
}

pub struct ScanControl {
    pub paused: AtomicBool,
    pub cancelled: AtomicBool,
    pub notify: Notify,
}

impl ScanControl {
    pub fn new() -> Self {
        Self {
            paused: AtomicBool::new(false),
            cancelled: AtomicBool::new(false),
            notify: Notify::new(),
        }
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
    }

    pub fn resume(&self) {
        self.paused.store(false, Ordering::SeqCst);
        self.notify.notify_waiters();
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.paused.store(false, Ordering::SeqCst);
        self.notify.notify_waiters();
    }
}

pub fn collect_temp_candidates(max_items: usize) -> Vec<TempCandidate> {
    let mut candidates = Vec::new();
    let mut temp_dirs: Vec<(PathBuf, &str)> = Vec::new();

    let user_temp = std::env::temp_dir();
    if user_temp.exists() {
        temp_dirs.push((user_temp, "User Temp"));
    }

    let win_temp = PathBuf::from("C:\\Windows\\Temp");
    if win_temp.exists() {
        temp_dirs.push((win_temp, "Windows Temp"));
    }

    if let Some(local_app) = dirs::data_local_dir() {
        let crash = local_app.join("CrashDumps");
        if crash.exists() {
            temp_dirs.push((crash, "CrashDumps"));
        }
    }

    let mut seen = HashSet::new();
    for (root, label) in temp_dirs {
        if is_reparse_or_symlink(&root) {
            continue;
        }
        let mut queue = VecDeque::new();
        queue.push_back((root, 0usize));
        while let Some((dir, depth)) = queue.pop_front() {
            if depth > 4 || candidates.len() >= max_items {
                break;
            }
            let Ok(rd) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in rd.flatten() {
                let path = entry.path();
                if is_reparse_or_symlink(&path) {
                    continue;
                }
                let Ok(meta) = entry.metadata() else {
                    continue;
                };
                if meta.is_dir() {
                    queue.push_back((path, depth + 1));
                } else if meta.is_file() {
                    let path_str = path.to_string_lossy().to_string();
                    if is_protected_path(&path) || !seen.insert(path_str.clone()) {
                        continue;
                    }
                    let modified_at = meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64)
                        .unwrap_or(0);
                    candidates.push(TempCandidate {
                        path: path_str,
                        name: entry.file_name().to_string_lossy().to_string(),
                        parent_dir: dir.to_string_lossy().to_string(),
                        size_bytes: meta.len(),
                        modified_at,
                        source_label: label.to_string(),
                    });
                }
            }
        }
    }

    candidates.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    candidates
}

#[allow(clippy::too_many_arguments)]
pub fn run_scan_blocking<F>(
    scan_id: String,
    mode: String,
    config: CustomScanConfig,
    partial_threshold: u64,
    control: Arc<ScanControl>,
    db: Option<&Database>,
    mut on_progress: F,
) -> ScanResultPayload
where
    F: FnMut(ScanProgressEvent) + Send,
{
    let started_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let started_inst = Instant::now();

    let files_scanned = AtomicU64::new(0);
    let folders_scanned = AtomicU64::new(0);
    let bytes_analyzed = AtomicU64::new(0);
    let skipped_files = AtomicU64::new(0);
    let perm_errors = AtomicU64::new(0);

    let allowed_cats: HashSet<String> = config.categories.iter().cloned().collect();
    let filter_by_cat = !allowed_cats.is_empty() && allowed_cats.len() < 8;

    let mut all_files: Vec<FileEntry> = Vec::new();
    let mut direct_folder_stats: HashMap<String, (u64, u64, u64)> = HashMap::new();
    let mut errors: Vec<ScanErrorItem> = Vec::new();
    let norm_exclusions = normalize_exclusions(&config.exclusions);
    let visited_dirs: Arc<Mutex<HashSet<String>>> = Arc::new(Mutex::new(HashSet::new()));

    struct DirScanBatch {
        dir_str: String,
        files: Vec<FileEntry>,
        errs: Vec<ScanErrorItem>,
        dir_bytes: u64,
        dir_file_count: u64,
        local_skipped: u64,
        sub_len: u64,
    }

    #[cfg(windows)]
    fn filetime_to_unix_secs(ft_low: u32, ft_high: u32) -> i64 {
        const WINDOWS_TO_UNIX_EPOCH_SECS: i64 = 11_644_473_600;
        let ticks = ((ft_high as u64) << 32) | (ft_low as u64);
        if ticks == 0 {
            return 0;
        }
        ((ticks / 10_000_000) as i64 - WINDOWS_TO_UNIX_EPOCH_SECS).max(0)
    }

    #[cfg(windows)]
    fn fast_read_dir(
        dir: &Path,
        is_quick: bool,
        norm_exclusions: &[String],
        filter_by_cat: bool,
        allowed_cats: &HashSet<String>,
        min_file_size_bytes: u64,
    ) -> Result<(String, Vec<PathBuf>, Vec<FileEntry>, Vec<ScanErrorItem>, u64, u64, u64), (String, ScanErrorItem)> {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
        use windows_sys::Win32::Storage::FileSystem::{
            FindClose, FindExInfoBasic, FindExSearchNameMatch, FindFirstFileExW, FindNextFileW,
            FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FIND_FIRST_EX_LARGE_FETCH,
            WIN32_FIND_DATAW,
        };

        let dir_str = dir.to_string_lossy().to_string();
        let trimmed = dir_str.trim_end_matches(['\\', '/']);
        let pattern_str = if trimmed.len() >= 220 && !trimmed.starts_with("\\\\?\\") {
            format!("\\\\?\\{}\\*", trimmed)
        } else {
            format!("{}\\*", trimmed)
        };
        let mut wide_pattern: Vec<u16> = std::ffi::OsStr::new(&pattern_str)
            .encode_wide()
            .collect();
        wide_pattern.push(0);

        let mut find_data: WIN32_FIND_DATAW = unsafe { std::mem::zeroed() };
        let handle = unsafe {
            FindFirstFileExW(
                wide_pattern.as_ptr(),
                FindExInfoBasic,
                &mut find_data as *mut WIN32_FIND_DATAW as *mut core::ffi::c_void,
                FindExSearchNameMatch,
                std::ptr::null(),
                FIND_FIRST_EX_LARGE_FETCH,
            )
        };

        if handle == INVALID_HANDLE_VALUE {
            let err = std::io::Error::last_os_error();
            let is_perm = err.kind() == std::io::ErrorKind::PermissionDenied;
            return Err((
                dir_str.clone(),
                ScanErrorItem {
                    path: dir_str,
                    reason: err.to_string(),
                    is_permission_error: is_perm,
                },
            ));
        }

        let mut subdirs = Vec::new();
        let mut files = Vec::new();
        let errs = Vec::new();
        let mut dir_bytes = 0u64;
        let mut dir_file_count = 0u64;
        let mut local_skipped = 0u64;
        let needs_sep = !dir_str.ends_with('\\') && !dir_str.ends_with('/');

        loop {
            let name_len = find_data
                .cFileName
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(find_data.cFileName.len());
            let name_slice = &find_data.cFileName[..name_len];
            // Skip "." and ".." without UTF-16 conversion
            let is_dot = (name_len == 1 && name_slice[0] == b'.' as u16)
                || (name_len == 2 && name_slice[0] == b'.' as u16 && name_slice[1] == b'.' as u16);

            if !is_dot {
                if (find_data.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
                    local_skipped += 1;
                } else {
                    let name = String::from_utf16_lossy(name_slice);
                    let mut full_path_str = String::with_capacity(
                        dir_str.len() + name.len() + if needs_sep { 1 } else { 0 },
                    );
                    full_path_str.push_str(&dir_str);
                    if needs_sep {
                        full_path_str.push('\\');
                    }
                    full_path_str.push_str(&name);

                    if (find_data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0 {
                        let sub_path = PathBuf::from(full_path_str);
                        if !is_excluded_normalized(&sub_path, norm_exclusions)
                            && !(is_quick && is_quick_skip_dir(&sub_path))
                        {
                            subdirs.push(sub_path);
                        } else {
                            local_skipped += 1;
                        }
                    } else {
                        let size_bytes = ((find_data.nFileSizeHigh as u64) << 32)
                            | (find_data.nFileSizeLow as u64);
                        if size_bytes < min_file_size_bytes {
                            local_skipped += 1;
                        } else {
                            let ext = name
                                .rsplit_once('.')
                                .map(|(_, e)| e.to_ascii_lowercase())
                                .unwrap_or_default();
                            let path_lower = full_path_str.to_ascii_lowercase();
                            let category = classify_category(&ext, &path_lower).to_string();

                            if filter_by_cat && !allowed_cats.contains(&category) {
                                local_skipped += 1;
                            } else {
                                let modified_at = filetime_to_unix_secs(
                                    find_data.ftLastWriteTime.dwLowDateTime,
                                    find_data.ftLastWriteTime.dwHighDateTime,
                                );
                                let acc_raw = filetime_to_unix_secs(
                                    find_data.ftLastAccessTime.dwLowDateTime,
                                    find_data.ftLastAccessTime.dwHighDateTime,
                                );
                                let accessed_at = if acc_raw > 0 { Some(acc_raw) } else { None };
                                let access_reliable =
                                    accessed_at.map(|a| a > 0 && a >= modified_at).unwrap_or(false);
                                let is_protected = is_protected_path(Path::new(&full_path_str));

                                dir_bytes += size_bytes;
                                dir_file_count += 1;
                                files.push(FileEntry {
                                    id: None,
                                    path: full_path_str,
                                    name,
                                    parent_dir: dir_str.clone(),
                                    extension: ext,
                                    category,
                                    size_bytes,
                                    modified_at,
                                    accessed_at,
                                    access_reliable,
                                    is_protected,
                                    hash: None,
                                });
                            }
                        }
                    }
                }
            }

            let next_ok = unsafe { FindNextFileW(handle, &mut find_data) };
            if next_ok == 0 {
                break;
            }
        }

        unsafe {
            FindClose(handle);
        }

        Ok((
            dir_str,
            subdirs,
            files,
            errs,
            dir_bytes,
            dir_file_count,
            local_skipped,
        ))
    }

    #[cfg(not(windows))]
    fn fast_read_dir(
        dir: &Path,
        is_quick: bool,
        norm_exclusions: &[String],
        filter_by_cat: bool,
        allowed_cats: &HashSet<String>,
        min_file_size_bytes: u64,
    ) -> Result<(String, Vec<PathBuf>, Vec<FileEntry>, Vec<ScanErrorItem>, u64, u64, u64), (String, ScanErrorItem)> {
        let dir_str = dir.to_string_lossy().to_string();
        let rd = match fs::read_dir(dir) {
            Ok(r) => r,
            Err(e) => {
                let is_perm = e.kind() == std::io::ErrorKind::PermissionDenied;
                return Err((
                    dir_str.clone(),
                    ScanErrorItem {
                        path: dir_str,
                        reason: e.to_string(),
                        is_permission_error: is_perm,
                    },
                ));
            }
        };
        let mut subdirs = Vec::new();
        let mut files = Vec::new();
        let mut errs = Vec::new();
        let mut dir_bytes = 0u64;
        let mut dir_file_count = 0u64;
        let mut local_skipped = 0u64;
        for entry in rd {
            let entry = match entry {
                Ok(e) => e,
                Err(e) => {
                    errs.push(ScanErrorItem {
                        path: dir_str.clone(),
                        reason: e.to_string(),
                        is_permission_error: e.kind() == std::io::ErrorKind::PermissionDenied,
                    });
                    continue;
                }
            };
            let path = entry.path();
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(e) => {
                    errs.push(ScanErrorItem {
                        path: path.to_string_lossy().to_string(),
                        reason: e.to_string(),
                        is_permission_error: e.kind() == std::io::ErrorKind::PermissionDenied,
                    });
                    continue;
                }
            };
            if is_metadata_reparse_or_symlink(&meta) {
                local_skipped += 1;
                continue;
            }
            if meta.is_dir() {
                if !is_excluded_normalized(&path, norm_exclusions)
                    && !(is_quick && is_quick_skip_dir(&path))
                {
                    subdirs.push(path);
                } else {
                    local_skipped += 1;
                }
            } else if meta.is_file() {
                let size_bytes = meta.len();
                if size_bytes < min_file_size_bytes {
                    local_skipped += 1;
                    continue;
                }
                let path_str = path.to_string_lossy().to_string();
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                let category = classify_category(&ext, &path_str.to_lowercase()).to_string();
                if filter_by_cat && !allowed_cats.contains(&category) {
                    local_skipped += 1;
                    continue;
                }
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
                let access_reliable =
                    accessed_at.map(|a| a > 0 && a >= modified_at).unwrap_or(false);
                dir_bytes += size_bytes;
                dir_file_count += 1;
                files.push(FileEntry {
                    id: None,
                    path: path_str,
                    name: entry.file_name().to_string_lossy().to_string(),
                    parent_dir: dir_str.clone(),
                    extension: ext,
                    category,
                    size_bytes,
                    modified_at,
                    accessed_at,
                    access_reliable,
                    is_protected: is_protected_path(&path),
                    hash: None,
                });
            }
        }
        Ok((dir_str, subdirs, files, errs, dir_bytes, dir_file_count, local_skipped))
    }

    let mut last_emit = Instant::now();
    let mut current_folder = config.targets.first().cloned().unwrap_or_default();
    let mut current_file = String::new();
    let is_quick = mode == "quick";
    let worker_count = if is_quick {
        config.max_concurrency.max(8).clamp(1, 16)
    } else {
        config.max_concurrency.clamp(1, 16)
    };
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(worker_count)
        .build()
        .ok();
    let mut max_progress: f64 = 1.0;

    on_progress(ScanProgressEvent {
        scan_id: scan_id.clone(),
        status: "running".to_string(),
        phase: "Starting scan".to_string(),
        progress_percent: max_progress,
        files_scanned: 0,
        folders_scanned: 0,
        bytes_analyzed: 0,
        current_folder: current_folder.clone(),
        current_file: current_file.clone(),
        speed_files_per_sec: 0.0,
        eta_seconds: None,
        permission_errors: 0,
        skipped_files: 0,
    });

    let initial_targets: Vec<PathBuf> = config
        .targets
        .iter()
        .map(PathBuf::from)
        .filter(|p| p.exists())
        .collect();

    if !initial_targets.is_empty() && !control.cancelled.load(Ordering::Relaxed) {
        let in_flight = AtomicUsize::new(0);
        let (tx, rx) = mpsc::channel::<DirScanBatch>();

        #[allow(clippy::too_many_arguments)]
        fn spawn_dir<'scope>(
            scope: &rayon::Scope<'scope>,
            dir: PathBuf,
            is_quick: bool,
            norm_exclusions: &'scope [String],
            filter_by_cat: bool,
            allowed_cats: &'scope HashSet<String>,
            min_file_size_bytes: u64,
            control: &'scope ScanControl,
            visited_dirs: &'scope Mutex<HashSet<String>>,
            files_scanned: &'scope AtomicU64,
            folders_scanned: &'scope AtomicU64,
            bytes_analyzed: &'scope AtomicU64,
            skipped_files: &'scope AtomicU64,
            perm_errors: &'scope AtomicU64,
            in_flight: &'scope AtomicUsize,
            tx: mpsc::Sender<DirScanBatch>,
        ) {
            if control.cancelled.load(Ordering::Relaxed) {
                in_flight.fetch_sub(1, Ordering::Relaxed);
                return;
            }
            while control.paused.load(Ordering::Relaxed) && !control.cancelled.load(Ordering::Relaxed)
            {
                std::thread::sleep(Duration::from_millis(60));
            }
            if control.cancelled.load(Ordering::Relaxed) {
                in_flight.fetch_sub(1, Ordering::Relaxed);
                return;
            }

            let dir_str = dir.to_string_lossy().to_string();
            {
                let norm = dir_str.to_ascii_lowercase();
                if let Ok(mut vis) = visited_dirs.lock() {
                    if !vis.insert(norm) {
                        in_flight.fetch_sub(1, Ordering::Relaxed);
                        return;
                    }
                }
            }

            if is_excluded_normalized(&dir, norm_exclusions)
                || (dir_str.len() > 3 && is_reparse_or_symlink(&dir))
            {
                skipped_files.fetch_add(1, Ordering::Relaxed);
                in_flight.fetch_sub(1, Ordering::Relaxed);
                return;
            }

            match fast_read_dir(
                &dir,
                is_quick,
                norm_exclusions,
                filter_by_cat,
                allowed_cats,
                min_file_size_bytes,
            ) {
                Ok((d_str, subdirs, files, errs, d_bytes, d_count, local_skipped)) => {
                    folders_scanned.fetch_add(1, Ordering::Relaxed);
                    files_scanned.fetch_add(d_count, Ordering::Relaxed);
                    bytes_analyzed.fetch_add(d_bytes, Ordering::Relaxed);
                    skipped_files.fetch_add(local_skipped, Ordering::Relaxed);
                    let perm_cnt = errs.iter().filter(|e| e.is_permission_error).count() as u64;
                    if perm_cnt > 0 {
                        perm_errors.fetch_add(perm_cnt, Ordering::Relaxed);
                    }

                    let sub_len = subdirs.len() as u64;
                    if !control.cancelled.load(Ordering::Relaxed) {
                        for sd in subdirs {
                            in_flight.fetch_add(1, Ordering::Relaxed);
                            let tx_sub = tx.clone();
                            scope.spawn(move |s| {
                                spawn_dir(
                                    s,
                                    sd,
                                    is_quick,
                                    norm_exclusions,
                                    filter_by_cat,
                                    allowed_cats,
                                    min_file_size_bytes,
                                    control,
                                    visited_dirs,
                                    files_scanned,
                                    folders_scanned,
                                    bytes_analyzed,
                                    skipped_files,
                                    perm_errors,
                                    in_flight,
                                    tx_sub,
                                );
                            });
                        }
                    }

                    let _ = tx.send(DirScanBatch {
                        dir_str: d_str,
                        files,
                        errs,
                        dir_bytes: d_bytes,
                        dir_file_count: d_count,
                        local_skipped,
                        sub_len,
                    });
                }
                Err((d_str, err_item)) => {
                    if err_item.is_permission_error {
                        perm_errors.fetch_add(1, Ordering::Relaxed);
                    }
                    let _ = tx.send(DirScanBatch {
                        dir_str: d_str,
                        files: Vec::new(),
                        errs: vec![err_item],
                        dir_bytes: 0,
                        dir_file_count: 0,
                        local_skipped: 0,
                        sub_len: 0,
                    });
                }
            }

            in_flight.fetch_sub(1, Ordering::Relaxed);
        }

        std::thread::scope(|t_scope| {
            let pool_ref = pool.as_ref();
            let ctrl_ref = control.as_ref();
            let vis_ref = visited_dirs.as_ref();
            let f_ref = &files_scanned;
            let d_ref = &folders_scanned;
            let b_ref = &bytes_analyzed;
            let s_ref = &skipped_files;
            let p_ref = &perm_errors;
            let inf_ref = &in_flight;
            let norm_ref = &norm_exclusions;
            let cats_ref = &allowed_cats;
            let min_sz = config.min_file_size_bytes;

            t_scope.spawn(move || {
                let run_scope = || {
                    rayon::scope(|s| {
                        for root in initial_targets {
                            inf_ref.fetch_add(1, Ordering::Relaxed);
                            let tx_root = tx.clone();
                            s.spawn(move |sub_s| {
                                spawn_dir(
                                    sub_s,
                                    root,
                                    is_quick,
                                    norm_ref,
                                    filter_by_cat,
                                    cats_ref,
                                    min_sz,
                                    ctrl_ref,
                                    vis_ref,
                                    f_ref,
                                    d_ref,
                                    b_ref,
                                    s_ref,
                                    p_ref,
                                    inf_ref,
                                    tx_root,
                                );
                            });
                        }
                    });
                };
                if let Some(p) = pool_ref {
                    p.install(run_scope);
                } else {
                    run_scope();
                }
                drop(tx);
            });

            loop {
                match rx.recv_timeout(Duration::from_millis(65)) {
                    Ok(mut batch) => {
                        let _ = batch.local_skipped;
                        current_folder = batch.dir_str.clone();
                        if let Some(last_f) = batch.files.last() {
                            current_file = last_f.name.clone();
                        }
                        direct_folder_stats.insert(
                            batch.dir_str,
                            (batch.dir_bytes, batch.dir_file_count, batch.sub_len),
                        );
                        all_files.append(&mut batch.files);
                        if errors.len() < 1000 && !batch.errs.is_empty() {
                            errors.append(&mut batch.errs);
                        }

                        // Drain immediately available items without waiting to reduce progress lock overhead
                        while let Ok(mut extra) = rx.try_recv() {
                            let _ = extra.local_skipped;
                            current_folder = extra.dir_str.clone();
                            if let Some(last_f) = extra.files.last() {
                                current_file = last_f.name.clone();
                            }
                            direct_folder_stats.insert(
                                extra.dir_str,
                                (extra.dir_bytes, extra.dir_file_count, extra.sub_len),
                            );
                            all_files.append(&mut extra.files);
                            if errors.len() < 1000 && !extra.errs.is_empty() {
                                errors.append(&mut extra.errs);
                            }
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }

                if control.paused.load(Ordering::Relaxed) && !control.cancelled.load(Ordering::Relaxed) {
                    on_progress(ScanProgressEvent {
                        scan_id: scan_id.clone(),
                        status: "paused".to_string(),
                        phase: "Paused".to_string(),
                        progress_percent: max_progress,
                        files_scanned: files_scanned.load(Ordering::Relaxed),
                        folders_scanned: folders_scanned.load(Ordering::Relaxed),
                        bytes_analyzed: bytes_analyzed.load(Ordering::Relaxed),
                        current_folder: current_folder.clone(),
                        current_file: current_file.clone(),
                        speed_files_per_sec: 0.0,
                        eta_seconds: None,
                        permission_errors: perm_errors.load(Ordering::Relaxed),
                        skipped_files: skipped_files.load(Ordering::Relaxed),
                    });
                    continue;
                }

                if !control.cancelled.load(Ordering::Relaxed)
                    && last_emit.elapsed().as_millis() >= 70
                {
                    last_emit = Instant::now();
                    let elapsed = started_inst.elapsed().as_secs_f64().max(0.05);
                    let f_count = files_scanned.load(Ordering::Relaxed);
                    let d_count = folders_scanned.load(Ordering::Relaxed);
                    let pending_dirs = in_flight.load(Ordering::Relaxed) as f64;
                    let ceiling = if config.compute_duplicates { 78.0 } else { 94.0 };
                    let raw_pct = ceiling
                        * ((d_count as f64) / ((d_count as f64) + pending_dirs * 0.75 + 1.0));
                    max_progress = max_progress.max(raw_pct.min(ceiling));
                    on_progress(ScanProgressEvent {
                        scan_id: scan_id.clone(),
                        status: "running".to_string(),
                        phase: "Scanning files".to_string(),
                        progress_percent: max_progress,
                        files_scanned: f_count,
                        folders_scanned: d_count,
                        bytes_analyzed: bytes_analyzed.load(Ordering::Relaxed),
                        current_folder: current_folder.clone(),
                        current_file: current_file.clone(),
                        speed_files_per_sec: f_count as f64 / elapsed,
                        eta_seconds: None,
                        permission_errors: perm_errors.load(Ordering::Relaxed),
                        skipped_files: skipped_files.load(Ordering::Relaxed),
                    });
                }
            }
        });
    }

    let cancelled = control.cancelled.load(Ordering::Relaxed);

    let duplicate_groups = if config.compute_duplicates && !cancelled {
        max_progress = max_progress.max(80.0);
        let elapsed_pre = started_inst.elapsed().as_secs_f64().max(0.05);
        let f_pre = files_scanned.load(Ordering::Relaxed);
        on_progress(ScanProgressEvent {
            scan_id: scan_id.clone(),
            status: "running".to_string(),
            phase: "Checking duplicates".to_string(),
            progress_percent: max_progress,
            files_scanned: f_pre,
            folders_scanned: folders_scanned.load(Ordering::Relaxed),
            bytes_analyzed: bytes_analyzed.load(Ordering::Relaxed),
            current_folder: "Comparing file sizes & BLAKE3 hashes".to_string(),
            current_file: current_file.clone(),
            speed_files_per_sec: f_pre as f64 / elapsed_pre,
            eta_seconds: None,
            permission_errors: perm_errors.load(Ordering::Relaxed),
            skipped_files: skipped_files.load(Ordering::Relaxed),
        });

        let progress_cb = std::sync::Mutex::new((&mut on_progress, Instant::now()));
        let f_total = files_scanned.load(Ordering::Relaxed);
        let d_total = folders_scanned.load(Ordering::Relaxed);
        let b_total = bytes_analyzed.load(Ordering::Relaxed);
        let p_total = perm_errors.load(Ordering::Relaxed);
        let s_total = skipped_files.load(Ordering::Relaxed);

        let groups = find_duplicates_controllable(
            &all_files,
            config.min_duplicate_size_bytes.max(1),
            partial_threshold,
            worker_count,
            db,
            &control.cancelled,
            &control.paused,
            |file_name, done, total| {
                if control.paused.load(Ordering::Relaxed) || control.cancelled.load(Ordering::Relaxed) {
                    return;
                }
                let Ok(mut guard) = progress_cb.lock() else {
                    return;
                };
                if done < total && guard.1.elapsed().as_millis() < 65 {
                    return;
                }
                guard.1 = Instant::now();
                let pct = if total > 0 {
                    80.0 + 16.0 * (done as f64 / total as f64)
                } else {
                    96.0
                };
                let elapsed_now = started_inst.elapsed().as_secs_f64().max(0.05);
                (guard.0)(ScanProgressEvent {
                    scan_id: scan_id.clone(),
                    status: "running".to_string(),
                    phase: "Checking duplicates".to_string(),
                    progress_percent: pct.min(96.0),
                    files_scanned: f_total,
                    folders_scanned: d_total,
                    bytes_analyzed: b_total,
                    current_folder: format!("Verifying duplicate hashes ({done}/{total})"),
                    current_file: file_name.to_string(),
                    speed_files_per_sec: f_total as f64 / elapsed_now,
                    eta_seconds: None,
                    permission_errors: p_total,
                    skipped_files: s_total,
                });
            },
        );
        max_progress = 96.0;
        groups
    } else {
        Vec::new()
    };

    let cancelled = control.cancelled.load(Ordering::Relaxed);
    if cancelled {
        let finished_epoch = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        return ScanResultPayload {
            summary: ScanSummary {
                scan_id,
                mode,
                started_at: started_epoch,
                finished_at: finished_epoch,
                duration_ms: started_inst.elapsed().as_millis() as u64,
                targets: config.targets,
                files_scanned: files_scanned.load(Ordering::Relaxed),
                folders_scanned: folders_scanned.load(Ordering::Relaxed),
                total_bytes_analyzed: bytes_analyzed.load(Ordering::Relaxed),
                duplicate_groups_count: 0,
                duplicate_files_count: 0,
                duplicate_recoverable_bytes: 0,
                large_files_count: 0,
                old_files_count: 0,
                temp_files_count: 0,
                temp_bytes: 0,
                potentially_recoverable_bytes: 0,
                permission_errors_count: errors.len(),
                skipped_files_count: skipped_files.load(Ordering::Relaxed),
                status: "cancelled".to_string(),
            },
            categories: Vec::new(),
            largest_folders: Vec::new(),
            duplicate_groups: Vec::new(),
            large_files: Vec::new(),
            old_files: Vec::new(),
            temp_candidates: Vec::new(),
            errors: Vec::new(),
            drive_stats: Vec::new(),
        };
    }

    if !cancelled {
        let elapsed_fin = started_inst.elapsed().as_secs_f64().max(0.05);
        let f_fin = files_scanned.load(Ordering::Relaxed);
        on_progress(ScanProgressEvent {
            scan_id: scan_id.clone(),
            status: "running".to_string(),
            phase: "Finalizing results".to_string(),
            progress_percent: 98.0_f64.max(max_progress),
            files_scanned: f_fin,
            folders_scanned: folders_scanned.load(Ordering::Relaxed),
            bytes_analyzed: bytes_analyzed.load(Ordering::Relaxed),
            current_folder: "Preparing scan summary".to_string(),
            current_file: String::new(),
            speed_files_per_sec: f_fin as f64 / elapsed_fin,
            eta_seconds: None,
            permission_errors: perm_errors.load(Ordering::Relaxed),
            skipped_files: skipped_files.load(Ordering::Relaxed),
        });
    }

    let all_cat_keys = [
        "images",
        "videos",
        "documents",
        "audio",
        "applications",
        "archives",
        "temporary",
        "other",
    ];
    let mut cat_totals: HashMap<&str, (u64, u64)> = HashMap::new();
    for k in all_cat_keys {
        cat_totals.insert(k, (0, 0));
    }
    for f in &all_files {
        let entry = cat_totals.entry(f.category.as_str()).or_insert((0, 0));
        entry.0 += f.size_bytes;
        entry.1 += 1;
    }
    let categories: Vec<CategoryStat> = all_cat_keys
        .iter()
        .map(|k| {
            let (sz, cnt) = cat_totals.get(k).copied().unwrap_or((0, 0));
            CategoryStat {
                category: (*k).to_string(),
                label: category_label(k).to_string(),
                size_bytes: sz,
                file_count: cnt,
            }
        })
        .collect();

    let mut cumulative_folders: HashMap<String, (String, u64, u64, u64)> = HashMap::new();
    for (dir_path, (d_bytes, d_files, d_subs)) in &direct_folder_stats {
        let name = Path::new(dir_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| dir_path.clone());
        cumulative_folders.insert(
            dir_path.clone(),
            (name, *d_bytes, *d_files, *d_subs),
        );
    }

    for (dir_path, (d_bytes, d_files, _)) in &direct_folder_stats {
        if *d_bytes == 0 && *d_files == 0 {
            continue;
        }
        let mut slice = dir_path.as_str();
        while let Some(pos) = slice.rfind(['\\', '/']) {
            let parent_slice = if pos == 2 && slice.as_bytes().get(1) == Some(&b':') {
                &slice[..=pos]
            } else if pos == 0 {
                break;
            } else {
                &slice[..pos]
            };
            if let Some(entry) = cumulative_folders.get_mut(parent_slice) {
                entry.1 += *d_bytes;
                entry.2 += *d_files;
            }
            if pos <= 3 && slice.as_bytes().get(1) == Some(&b':') {
                break;
            }
            slice = &slice[..pos];
        }
    }

    let mut largest_folders: Vec<FolderStat> = cumulative_folders
        .into_iter()
        .map(|(path, (name, size_bytes, file_count, folder_count))| FolderStat {
            path,
            name,
            size_bytes,
            file_count,
            folder_count,
        })
        .collect();
    largest_folders.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    largest_folders.truncate(1500);

    let mut large_files: Vec<FileEntry> = all_files
        .iter()
        .filter(|f| f.size_bytes >= config.large_file_threshold_bytes)
        .cloned()
        .collect();
    large_files.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    large_files.truncate(1500);

    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let old_cutoff = now_secs - (config.old_file_days_threshold as i64) * 86400;

    let mut old_files: Vec<FileEntry> = all_files
        .iter()
        .filter(|f| {
            let ref_ts = if f.access_reliable {
                f.accessed_at.unwrap_or(f.modified_at)
            } else {
                f.modified_at
            };
            ref_ts > 0 && ref_ts <= old_cutoff
        })
        .cloned()
        .collect();
    old_files.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    old_files.truncate(1500);

    let temp_candidates = if is_quick {
        collect_temp_candidates(350)
    } else {
        let mut from_scan: Vec<TempCandidate> = all_files
            .iter()
            .filter(|f| f.category == "temporary" && !f.is_protected)
            .map(|f| TempCandidate {
                path: f.path.clone(),
                name: f.name.clone(),
                parent_dir: f.parent_dir.clone(),
                size_bytes: f.size_bytes,
                modified_at: f.modified_at,
                source_label: "Temporary File".to_string(),
            })
            .collect();
        from_scan.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        from_scan.truncate(1000);
        from_scan
    };

    let duplicate_files_count: usize = duplicate_groups.iter().map(|g| g.copy_count).sum();
    let duplicate_recoverable_bytes: u64 = duplicate_groups
        .iter()
        .map(|g| g.recoverable_bytes)
        .sum();
    let temp_bytes: u64 = temp_candidates.iter().map(|t| t.size_bytes).sum();

    let finished_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let duration_ms = started_inst.elapsed().as_millis() as u64;

    let summary = ScanSummary {
        scan_id: scan_id.clone(),
        mode,
        started_at: started_epoch,
        finished_at: finished_epoch,
        duration_ms,
        targets: config.targets,
        files_scanned: files_scanned.load(Ordering::Relaxed),
        folders_scanned: folders_scanned.load(Ordering::Relaxed),
        total_bytes_analyzed: bytes_analyzed.load(Ordering::Relaxed),
        duplicate_groups_count: duplicate_groups.len(),
        duplicate_files_count,
        duplicate_recoverable_bytes,
        large_files_count: large_files.len(),
        old_files_count: old_files.len(),
        temp_files_count: temp_candidates.len(),
        temp_bytes,
        potentially_recoverable_bytes: duplicate_recoverable_bytes + temp_bytes,
        permission_errors_count: errors.len(),
        skipped_files_count: skipped_files.load(Ordering::Relaxed),
        status: if cancelled {
            "cancelled".to_string()
        } else {
            "completed".to_string()
        },
    };

    let mut drive_map: HashMap<String, (u64, u64, u64, usize, usize)> = HashMap::new();
    for f in &all_files {
        let drv = extract_drive_root(&f.path);
        let entry = drive_map.entry(drv).or_insert((0, 0, 0, 0, 0));
        entry.0 += 1;
        entry.2 += f.size_bytes;
    }
    for dir_path in direct_folder_stats.keys() {
        let drv = extract_drive_root(dir_path);
        let entry = drive_map.entry(drv).or_insert((0, 0, 0, 0, 0));
        entry.1 += 1;
    }
    for f in &large_files {
        let drv = extract_drive_root(&f.path);
        let entry = drive_map.entry(drv).or_insert((0, 0, 0, 0, 0));
        entry.3 += 1;
    }
    for grp in &duplicate_groups {
        for df in &grp.files {
            let drv = extract_drive_root(&df.path);
            let entry = drive_map.entry(drv).or_insert((0, 0, 0, 0, 0));
            entry.4 += 1;
        }
    }
    let mut drive_stats: Vec<DriveScanStat> = drive_map
        .into_iter()
        .map(
            |(drive, (files_scanned, folders_scanned, bytes_analyzed, large_files_count, duplicate_files_count))| {
                DriveScanStat {
                    drive,
                    files_scanned,
                    folders_scanned,
                    bytes_analyzed,
                    large_files_count,
                    duplicate_files_count,
                }
            },
        )
        .collect();
    drive_stats.sort_by(|a, b| a.drive.cmp(&b.drive));

    ScanResultPayload {
        summary,
        categories,
        largest_folders,
        duplicate_groups,
        large_files,
        old_files,
        temp_candidates,
        errors,
        drive_stats,
    }
}

pub fn quick_to_custom(cfg: QuickScanConfig) -> CustomScanConfig {
    CustomScanConfig {
        targets: cfg.targets,
        categories: vec![
            "images".to_string(),
            "videos".to_string(),
            "documents".to_string(),
            "audio".to_string(),
            "applications".to_string(),
            "archives".to_string(),
            "temporary".to_string(),
            "other".to_string(),
        ],
        min_file_size_bytes: 0,
        large_file_threshold_bytes: cfg.large_file_threshold_bytes,
        old_file_days_threshold: 90,
        // Quick Scan skips tiny noise files (< 32 KB) and OS/dev caches so scanning finishes rapidly
        min_duplicate_size_bytes: cfg.min_duplicate_size_bytes.max(32_768),
        exclusions: cfg.exclusions,
        max_concurrency: cfg.max_concurrency.max(8),
        compute_duplicates: true,
    }
}
