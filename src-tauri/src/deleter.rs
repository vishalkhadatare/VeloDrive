use std::fs;

use crate::db::Database;
use crate::models::{DeletionItemResult, DeletionRequest, DeletionResult, RecycleBinStats};
use crate::safety::validate_deletable_path;

#[cfg(windows)]
use windows_sys::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHQueryRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI,
    SHERB_NOSOUND, SHQUERYRBINFO,
};

pub fn delete_files(req: &DeletionRequest, db: Option<&Database>) -> DeletionResult {
    let mut results: Vec<Option<DeletionItemResult>> = vec![None; req.paths.len()];
    let mut valid_items: Vec<(usize, String, std::path::PathBuf, u64)> = Vec::new();
    let mut succeeded_count = 0usize;
    let mut failed_count = 0usize;
    let mut reclaimed_bytes = 0u64;
    let mut deleted_paths: Vec<String> = Vec::new();

    for (idx, raw_path) in req.paths.iter().enumerate() {
        match validate_deletable_path(raw_path) {
            Ok(p) => {
                let size_bytes = fs::symlink_metadata(&p).map(|m| m.len()).unwrap_or(0);
                valid_items.push((idx, raw_path.clone(), p, size_bytes));
            }
            Err(err) => {
                failed_count += 1;
                results[idx] = Some(DeletionItemResult {
                    path: raw_path.clone(),
                    size_bytes: 0,
                    success: false,
                    error: Some(err),
                });
            }
        }
    }

    if req.permanent {
        for (idx, raw_path, validated, size_bytes) in valid_items {
            match fs::remove_file(&validated) {
                Ok(()) => {
                    succeeded_count += 1;
                    reclaimed_bytes += size_bytes;
                    deleted_paths.push(raw_path.clone());
                    results[idx] = Some(DeletionItemResult {
                        path: raw_path,
                        size_bytes,
                        success: true,
                        error: None,
                    });
                }
                Err(err) => {
                    failed_count += 1;
                    results[idx] = Some(DeletionItemResult {
                        path: raw_path,
                        size_bytes: 0,
                        success: false,
                        error: Some(err.to_string()),
                    });
                }
            }
        }
    } else {
        for chunk in valid_items.chunks(250) {
            let chunk_paths: Vec<&std::path::Path> =
                chunk.iter().map(|(_, _, p, _)| p.as_path()).collect();
            if trash::delete_all(&chunk_paths).is_ok() {
                for (idx, raw_path, _, size_bytes) in chunk {
                    succeeded_count += 1;
                    reclaimed_bytes += *size_bytes;
                    deleted_paths.push(raw_path.clone());
                    results[*idx] = Some(DeletionItemResult {
                        path: raw_path.clone(),
                        size_bytes: *size_bytes,
                        success: true,
                        error: None,
                    });
                }
            } else {
                // Fall back per-file so one locked item does not abort the chunk
                for (idx, raw_path, validated, size_bytes) in chunk {
                    match trash::delete(validated) {
                        Ok(()) => {
                            succeeded_count += 1;
                            reclaimed_bytes += *size_bytes;
                            deleted_paths.push(raw_path.clone());
                            results[*idx] = Some(DeletionItemResult {
                                path: raw_path.clone(),
                                size_bytes: *size_bytes,
                                success: true,
                                error: None,
                            });
                        }
                        Err(err) => {
                            failed_count += 1;
                            results[*idx] = Some(DeletionItemResult {
                                path: raw_path.clone(),
                                size_bytes: 0,
                                success: false,
                                error: Some(err.to_string()),
                            });
                        }
                    }
                }
            }
        }
    }

    let final_results: Vec<DeletionItemResult> = results.into_iter().flatten().collect();

    if let Some(database) = db {
        if !deleted_paths.is_empty() {
            let _ = database.prune_deleted_paths(&deleted_paths);
        }
        if succeeded_count > 0 || failed_count > 0 {
            let _ = database.record_cleanup(
                &req.source,
                req.permanent,
                succeeded_count,
                failed_count,
                reclaimed_bytes,
            );
        }
    }

    DeletionResult {
        total_requested: req.paths.len(),
        succeeded_count,
        failed_count,
        reclaimed_bytes,
        permanent: req.permanent,
        results: final_results,
    }
}

pub fn get_recycle_bin_stats() -> RecycleBinStats {
    #[cfg(windows)]
    unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
            i64Size: 0,
            i64NumItems: 0,
        };
        let hr = SHQueryRecycleBinW(std::ptr::null(), &mut info);
        if hr == 0 {
            return RecycleBinStats {
                item_count: info.i64NumItems.max(0) as u64,
                total_bytes: info.i64Size.max(0) as u64,
            };
        }
    }
    RecycleBinStats {
        item_count: 0,
        total_bytes: 0,
    }
}

pub fn empty_recycle_bin(db: Option<&Database>) -> DeletionResult {
    let stats_before = get_recycle_bin_stats();

    #[cfg(windows)]
    {
        let hr = unsafe {
            SHEmptyRecycleBinW(
                std::ptr::null_mut(),
                std::ptr::null(),
                SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
            )
        };
        if hr == 0 {
            if let Some(database) = db {
                let _ = database.record_cleanup(
                    "recycle-bin",
                    true,
                    stats_before.item_count as usize,
                    0,
                    stats_before.total_bytes,
                );
            }
            return DeletionResult {
                total_requested: stats_before.item_count as usize,
                succeeded_count: stats_before.item_count as usize,
                failed_count: 0,
                reclaimed_bytes: stats_before.total_bytes,
                permanent: true,
                results: Vec::new(),
            };
        }
        return DeletionResult {
            total_requested: stats_before.item_count as usize,
            succeeded_count: 0,
            failed_count: stats_before.item_count as usize,
            reclaimed_bytes: 0,
            permanent: true,
            results: vec![DeletionItemResult {
                path: "Windows Recycle Bin".to_string(),
                size_bytes: 0,
                success: false,
                error: Some(format!("SHEmptyRecycleBinW failed (HRESULT 0x{hr:08x})")),
            }],
        };
    }

    #[cfg(not(windows))]
    {
        DeletionResult {
            total_requested: 0,
            succeeded_count: 0,
            failed_count: 0,
            reclaimed_bytes: 0,
            permanent: true,
            results: Vec::new(),
        }
    }
}

