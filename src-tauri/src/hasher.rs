use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use rayon::prelude::*;

use crate::db::Database;
use crate::models::{DuplicateFileItem, DuplicateGroup, FileEntry};

const CHUNK_SIZE: usize = 8 * 1024;
const HEAD_PROBE_SIZE: usize = 4096;
pub const FULL_HASH_BUF: usize = 256 * 1024;

/// Ultra-fast 4 KB head-only BLAKE3 digest (1 read at offset 0, zero seeks, zero heap allocation).
#[inline]
pub fn compute_head_hash_4k(path: &Path) -> Result<[u8; 32], String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut buf = [0u8; HEAD_PROBE_SIZE];
    let n = file.read(&mut buf).map_err(|e| e.to_string())?;
    Ok(*blake3::hash(&buf[..n]).as_bytes())
}

/// Computes a fast partial BLAKE3 fingerprint using head, middle, and tail stack buffers.
pub fn compute_partial_hash(path: &Path, size_bytes: u64) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = [0u8; CHUNK_SIZE];

    // Head chunk
    let n = file.read(&mut buf).map_err(|e| e.to_string())?;
    hasher.update(&buf[..n]);

    if size_bytes > (CHUNK_SIZE as u64) * 2 {
        // Middle chunk
        let mid = (size_bytes / 2).saturating_sub((CHUNK_SIZE / 2) as u64);
        file.seek(SeekFrom::Start(mid)).map_err(|e| e.to_string())?;
        let n_mid = file.read(&mut buf).map_err(|e| e.to_string())?;
        hasher.update(&buf[..n_mid]);
    }

    if size_bytes > CHUNK_SIZE as u64 {
        // Tail chunk
        let tail = size_bytes.saturating_sub(CHUNK_SIZE as u64);
        file.seek(SeekFrom::Start(tail)).map_err(|e| e.to_string())?;
        let n_tail = file.read(&mut buf).map_err(|e| e.to_string())?;
        hasher.update(&buf[..n_tail]);
    }

    Ok(hasher.finalize().to_hex().to_string())
}

/// Computes full BLAKE3 hash reusing caller-provided scratch buffer, respecting cancel & pause.
pub fn compute_full_hash_controllable_with_buf(
    path: &Path,
    buf: &mut [u8],
    cancel_flag: &AtomicBool,
    pause_flag: &AtomicBool,
) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = blake3::Hasher::new();

    loop {
        while pause_flag.load(Ordering::Relaxed) && !cancel_flag.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(60));
        }
        if cancel_flag.load(Ordering::Relaxed) {
            return Err("Cancelled".to_string());
        }
        let n = file.read(buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }

    Ok(hasher.finalize().to_hex().to_string())
}

/// Computes the full cryptographic BLAKE3 hash of a file in streaming chunks.
pub fn compute_full_hash(path: &Path, cancel_flag: &AtomicBool) -> Result<String, String> {
    let pause_dummy = AtomicBool::new(false);
    let mut buf = vec![0u8; FULL_HASH_BUF];
    compute_full_hash_controllable_with_buf(path, &mut buf, cancel_flag, &pause_dummy)
}

/// Detects true content-identical duplicate files using:
/// 1) Size grouping
/// 2) Partial BLAKE3 hashing for files larger than `partial_threshold`
/// 3) SQLite hash cache lookup (validated by size_bytes + modified_at)
/// 4) Parallel full BLAKE3 hashing
pub fn find_duplicates(
    files: &[FileEntry],
    min_size_bytes: u64,
    partial_threshold: u64,
    max_threads: usize,
    db: Option<&Database>,
    cancel_flag: &AtomicBool,
) -> Vec<DuplicateGroup> {
    find_duplicates_with_progress(
        files,
        min_size_bytes,
        partial_threshold,
        max_threads,
        db,
        cancel_flag,
        |_, _, _| {},
    )
}

pub fn find_duplicates_with_progress<F>(
    files: &[FileEntry],
    min_size_bytes: u64,
    partial_threshold: u64,
    max_threads: usize,
    db: Option<&Database>,
    cancel_flag: &AtomicBool,
    on_hash_progress: F,
) -> Vec<DuplicateGroup>
where
    F: Fn(&str, usize, usize) + Sync,
{
    use std::sync::atomic::AtomicUsize;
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

    let effective_partial_threshold = partial_threshold.min(16_384);
    let mut partial_candidates: Vec<&FileEntry> = Vec::new();
    let mut small_candidates: Vec<&FileEntry> = Vec::new();

    for (size, bucket) in candidate_buckets {
        if size > effective_partial_threshold {
            partial_candidates.extend(bucket);
        } else {
            small_candidates.extend(bucket);
        }
    }

    let mut needs_full_hash: Vec<&FileEntry> = small_candidates;

    // Step 2A: Fast 4 KB head-only sieve (1 small read, 0 seeks, drops >90% false positives)
    let mut mid_tail_candidates: Vec<&FileEntry> = Vec::new();
    if !partial_candidates.is_empty() && !cancel_flag.load(Ordering::Relaxed) {
        let compute_heads = || -> Vec<Option<(u64, [u8; 32], &FileEntry)>> {
            partial_candidates
                .par_iter()
                .map(|entry| {
                    if cancel_flag.load(Ordering::Relaxed) {
                        return None;
                    }
                    compute_head_hash_4k(Path::new(&entry.path))
                        .ok()
                        .map(|hh| (entry.size_bytes, hh, *entry))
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

    // Step 2B: Head+Mid+Tail check for >128 KB files that matched on 4 KB head
    if !mid_tail_candidates.is_empty() && !cancel_flag.load(Ordering::Relaxed) {
        let compute_partials = || -> Vec<Option<(u64, String, &FileEntry)>> {
            mid_tail_candidates
                .par_iter()
                .map(|entry| {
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

    if needs_full_hash.is_empty() || cancel_flag.load(Ordering::Relaxed) {
        return Vec::new();
    }

    // Step 3: Check SQLite hash cache in one bulk query before reading entire files
    let mut cached_or_computed: Vec<(String, &FileEntry)> = Vec::with_capacity(needs_full_hash.len());
    let mut uncached: Vec<&FileEntry> = Vec::new();
    let cached_map = db.map(|database| database.load_all_cached_hashes());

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

    // Step 4: Full BLAKE3 hashing on uncached candidates reusing 256 KB per-thread scratch buffer
    if !uncached.is_empty() && !cancel_flag.load(Ordering::Relaxed) {
        let total_to_hash = uncached.len();
        let done_counter = AtomicUsize::new(0);
        if let Some(first) = uncached.first() {
            on_hash_progress(&first.name, 0, total_to_hash);
        }
        let pause_dummy = AtomicBool::new(false);
        let compute_fulls = || -> Vec<Option<(String, &FileEntry)>> {
            uncached
                .par_iter()
                .map_init(
                    || vec![0u8; FULL_HASH_BUF],
                    |buf, entry| {
                        if cancel_flag.load(Ordering::Relaxed) {
                            return None;
                        }
                        let res = compute_full_hash_controllable_with_buf(
                            Path::new(&entry.path),
                            buf,
                            cancel_flag,
                            &pause_dummy,
                        )
                        .ok()
                        .map(|h| (h, *entry));
                        let done = done_counter.fetch_add(1, Ordering::Relaxed) + 1;
                        if done % 64 == 0 || done == total_to_hash {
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

    // Step 5: Group by (size_bytes, full_hash)
    let mut groups_map: HashMap<(u64, String), Vec<&FileEntry>> = HashMap::new();
    for (hash, entry) in cached_or_computed {
        groups_map
            .entry((entry.size_bytes, hash))
            .or_default()
            .push(entry);
    }

    let mut groups: Vec<DuplicateGroup> = groups_map
        .into_iter()
        .filter(|(_, list)| list.len() >= 2)
        .map(|((size_bytes, hash), list)| {
            let copy_count = list.len();
            let recoverable_bytes = size_bytes.saturating_mul((copy_count - 1) as u64);
            let category = list
                .first()
                .map(|f| f.category.clone())
                .unwrap_or_else(|| "other".to_string());
            let files = list
                .into_iter()
                .map(|f| DuplicateFileItem {
                    path: f.path.clone(),
                    name: f.name.clone(),
                    parent_dir: f.parent_dir.clone(),
                    size_bytes: f.size_bytes,
                    category: f.category.clone(),
                    modified_at: f.modified_at,
                    is_protected: f.is_protected,
                })
                .collect();

            DuplicateGroup {
                hash,
                size_bytes,
                copy_count,
                recoverable_bytes,
                category,
                files,
            }
        })
        .collect();

    groups.sort_by(|a, b| b.recoverable_bytes.cmp(&a.recoverable_bytes));
    groups
}
