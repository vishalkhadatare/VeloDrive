use std::path::Path;
use std::sync::Mutex;

use rusqlite::{params, Connection};

use crate::models::{
    AppSettings, CategoryStat, CleanupHistoryRecord, DriveScanStat, DuplicateFileItem,
    DuplicateGroup, FileEntry, FolderStat, ScanErrorItem, ScanResultPayload, ScanSummary,
    TempCandidate,
};

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            ",
        )
        .map_err(|e| e.to_string())?;

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scans (
                scan_id TEXT PRIMARY KEY,
                mode TEXT NOT NULL,
                started_at INTEGER NOT NULL,
                finished_at INTEGER NOT NULL,
                duration_ms INTEGER NOT NULL,
                targets_json TEXT NOT NULL,
                files_scanned INTEGER NOT NULL,
                folders_scanned INTEGER NOT NULL,
                total_bytes_analyzed INTEGER NOT NULL,
                duplicate_groups_count INTEGER NOT NULL,
                duplicate_files_count INTEGER NOT NULL,
                duplicate_recoverable_bytes INTEGER NOT NULL,
                large_files_count INTEGER NOT NULL,
                old_files_count INTEGER NOT NULL,
                temp_files_count INTEGER NOT NULL,
                temp_bytes INTEGER NOT NULL,
                potentially_recoverable_bytes INTEGER NOT NULL,
                permission_errors_count INTEGER NOT NULL,
                skipped_files_count INTEGER NOT NULL,
                status TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scan_categories (
                scan_id TEXT NOT NULL,
                category TEXT NOT NULL,
                label TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                file_count INTEGER NOT NULL,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS scan_folders (
                scan_id TEXT NOT NULL,
                path TEXT NOT NULL,
                name TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                file_count INTEGER NOT NULL,
                folder_count INTEGER NOT NULL,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_scan_folders_scan_size ON scan_folders(scan_id, size_bytes DESC);

            CREATE TABLE IF NOT EXISTS scan_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scan_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                path TEXT NOT NULL,
                name TEXT NOT NULL,
                parent_dir TEXT NOT NULL,
                extension TEXT NOT NULL,
                category TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                modified_at INTEGER NOT NULL,
                accessed_at INTEGER,
                access_reliable INTEGER NOT NULL,
                is_protected INTEGER NOT NULL,
                hash TEXT,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_scan_files_scan_kind ON scan_files(scan_id, kind);

            CREATE TABLE IF NOT EXISTS duplicate_groups (
                scan_id TEXT NOT NULL,
                hash TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                copy_count INTEGER NOT NULL,
                recoverable_bytes INTEGER NOT NULL,
                category TEXT NOT NULL,
                PRIMARY KEY (scan_id, hash),
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS duplicate_files (
                scan_id TEXT NOT NULL,
                hash TEXT NOT NULL,
                path TEXT NOT NULL,
                name TEXT NOT NULL,
                parent_dir TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                category TEXT NOT NULL,
                modified_at INTEGER NOT NULL,
                is_protected INTEGER NOT NULL,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_dup_files_scan ON duplicate_files(scan_id, hash);

            CREATE TABLE IF NOT EXISTS scan_temp_candidates (
                scan_id TEXT NOT NULL,
                path TEXT NOT NULL,
                name TEXT NOT NULL,
                parent_dir TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                modified_at INTEGER NOT NULL,
                source_label TEXT NOT NULL,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS scan_errors (
                scan_id TEXT NOT NULL,
                path TEXT NOT NULL,
                reason TEXT NOT NULL,
                is_permission_error INTEGER NOT NULL,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS hash_cache (
                path TEXT PRIMARY KEY,
                size_bytes INTEGER NOT NULL,
                modified_at INTEGER NOT NULL,
                full_hash TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cleanup_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                executed_at INTEGER NOT NULL,
                source TEXT NOT NULL,
                permanent INTEGER NOT NULL,
                files_deleted INTEGER NOT NULL,
                files_failed INTEGER NOT NULL,
                reclaimed_bytes INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS scan_drive_stats (
                scan_id TEXT NOT NULL,
                drive TEXT NOT NULL,
                files_scanned INTEGER NOT NULL,
                folders_scanned INTEGER NOT NULL,
                bytes_analyzed INTEGER NOT NULL,
                large_files_count INTEGER NOT NULL,
                duplicate_files_count INTEGER NOT NULL,
                FOREIGN KEY (scan_id) REFERENCES scans(scan_id) ON DELETE CASCADE
            );
            ",
        )
        .map_err(|e| e.to_string())
    }

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT json FROM settings WHERE id = 1")
            .map_err(|e| e.to_string())?;
        let row: Option<String> = stmt.query_row([], |r| r.get(0)).ok();
        match row {
            Some(json) => serde_json::from_str(&json).map_err(|e| e.to_string()),
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (id, json) VALUES (1, ?1)
             ON CONFLICT(id) DO UPDATE SET json = excluded.json",
            params![json],
        )
        .map_err(|e| e.to_string())?;
        Ok(settings.clone())
    }

    pub fn load_all_cached_hashes(&self) -> std::collections::HashMap<String, (u64, i64, String)> {
        let mut map = std::collections::HashMap::new();
        let Ok(conn) = self.conn.lock() else {
            return map;
        };
        let Ok(mut stmt) = conn.prepare("SELECT path, size_bytes, modified_at, full_hash FROM hash_cache") else {
            return map;
        };
        if let Ok(rows) = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)? as u64,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
            ))
        }) {
            for row in rows.flatten() {
                map.insert(row.0, (row.1, row.2, row.3));
            }
        }
        map
    }

    pub fn get_cached_hash(
        &self,
        path: &str,
        size_bytes: u64,
        modified_at: i64,
    ) -> Option<String> {
        let conn = self.conn.lock().ok()?;
        let mut stmt = conn
            .prepare(
                "SELECT full_hash FROM hash_cache WHERE path = ?1 AND size_bytes = ?2 AND modified_at = ?3",
            )
            .ok()?;
        stmt.query_row(params![path, size_bytes as i64, modified_at], |r| r.get(0))
            .ok()
    }

    pub fn put_cached_hashes(&self, entries: &[(String, u64, i64, String)]) -> Result<(), String> {
        if entries.is_empty() {
            return Ok(());
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO hash_cache (path, size_bytes, modified_at, full_hash, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)
                     ON CONFLICT(path) DO UPDATE SET
                       size_bytes = excluded.size_bytes,
                       modified_at = excluded.modified_at,
                       full_hash = excluded.full_hash,
                       updated_at = excluded.updated_at",
                )
                .map_err(|e| e.to_string())?;

            for (path, size_bytes, modified_at, full_hash) in entries {
                stmt.execute(params![
                    path,
                    *size_bytes as i64,
                    *modified_at,
                    full_hash,
                    now
                ])
                .map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn save_scan_result(&self, payload: &ScanResultPayload) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let s = &payload.summary;
        let targets_json = serde_json::to_string(&s.targets).map_err(|e| e.to_string())?;

        tx.execute(
            "INSERT OR REPLACE INTO scans (
                scan_id, mode, started_at, finished_at, duration_ms, targets_json,
                files_scanned, folders_scanned, total_bytes_analyzed,
                duplicate_groups_count, duplicate_files_count, duplicate_recoverable_bytes,
                large_files_count, old_files_count, temp_files_count, temp_bytes,
                potentially_recoverable_bytes, permission_errors_count, skipped_files_count, status
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
            params![
                s.scan_id,
                s.mode,
                s.started_at,
                s.finished_at,
                s.duration_ms as i64,
                targets_json,
                s.files_scanned as i64,
                s.folders_scanned as i64,
                s.total_bytes_analyzed as i64,
                s.duplicate_groups_count as i64,
                s.duplicate_files_count as i64,
                s.duplicate_recoverable_bytes as i64,
                s.large_files_count as i64,
                s.old_files_count as i64,
                s.temp_files_count as i64,
                s.temp_bytes as i64,
                s.potentially_recoverable_bytes as i64,
                s.permission_errors_count as i64,
                s.skipped_files_count as i64,
                s.status,
            ],
        )
        .map_err(|e| e.to_string())?;

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO scan_categories (scan_id, category, label, size_bytes, file_count)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                )
                .map_err(|e| e.to_string())?;
            for c in &payload.categories {
                stmt.execute(params![
                    s.scan_id,
                    c.category,
                    c.label,
                    c.size_bytes as i64,
                    c.file_count as i64
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO scan_folders (scan_id, path, name, size_bytes, file_count, folder_count)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                )
                .map_err(|e| e.to_string())?;
            for f in payload.largest_folders.iter().take(2000) {
                stmt.execute(params![
                    s.scan_id,
                    f.path,
                    f.name,
                    f.size_bytes as i64,
                    f.file_count as i64,
                    f.folder_count as i64
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO scan_files (
                        scan_id, kind, path, name, parent_dir, extension, category,
                        size_bytes, modified_at, accessed_at, access_reliable, is_protected, hash
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                )
                .map_err(|e| e.to_string())?;

            for f in payload.large_files.iter().take(2000) {
                stmt.execute(params![
                    s.scan_id,
                    "large",
                    f.path,
                    f.name,
                    f.parent_dir,
                    f.extension,
                    f.category,
                    f.size_bytes as i64,
                    f.modified_at,
                    f.accessed_at,
                    f.access_reliable as i64,
                    f.is_protected as i64,
                    f.hash
                ])
                .map_err(|e| e.to_string())?;
            }

            for f in payload.old_files.iter().take(2000) {
                stmt.execute(params![
                    s.scan_id,
                    "old",
                    f.path,
                    f.name,
                    f.parent_dir,
                    f.extension,
                    f.category,
                    f.size_bytes as i64,
                    f.modified_at,
                    f.accessed_at,
                    f.access_reliable as i64,
                    f.is_protected as i64,
                    f.hash
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        {
            let mut grp_stmt = tx
                .prepare(
                    "INSERT INTO duplicate_groups (scan_id, hash, size_bytes, copy_count, recoverable_bytes, category)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                )
                .map_err(|e| e.to_string())?;
            let mut file_stmt = tx
                .prepare(
                    "INSERT INTO duplicate_files (scan_id, hash, path, name, parent_dir, size_bytes, category, modified_at, is_protected)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )
                .map_err(|e| e.to_string())?;

            for g in &payload.duplicate_groups {
                grp_stmt
                    .execute(params![
                        s.scan_id,
                        g.hash,
                        g.size_bytes as i64,
                        g.copy_count as i64,
                        g.recoverable_bytes as i64,
                        g.category
                    ])
                    .map_err(|e| e.to_string())?;
                for df in &g.files {
                    file_stmt
                        .execute(params![
                            s.scan_id,
                            g.hash,
                            df.path,
                            df.name,
                            df.parent_dir,
                            df.size_bytes as i64,
                            df.category,
                            df.modified_at,
                            df.is_protected as i64
                        ])
                        .map_err(|e| e.to_string())?;
                }
            }
        }

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO scan_temp_candidates (scan_id, path, name, parent_dir, size_bytes, modified_at, source_label)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                )
                .map_err(|e| e.to_string())?;
            for t in payload.temp_candidates.iter().take(2000) {
                stmt.execute(params![
                    s.scan_id,
                    t.path,
                    t.name,
                    t.parent_dir,
                    t.size_bytes as i64,
                    t.modified_at,
                    t.source_label
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO scan_errors (scan_id, path, reason, is_permission_error)
                     VALUES (?1, ?2, ?3, ?4)",
                )
                .map_err(|e| e.to_string())?;
            for err in payload.errors.iter().take(500) {
                stmt.execute(params![
                    s.scan_id,
                    err.path,
                    err.reason,
                    err.is_permission_error as i64
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO scan_drive_stats (
                        scan_id, drive, files_scanned, folders_scanned,
                        bytes_analyzed, large_files_count, duplicate_files_count
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                )
                .map_err(|e| e.to_string())?;
            for ds in &payload.drive_stats {
                stmt.execute(params![
                    s.scan_id,
                    ds.drive,
                    ds.files_scanned as i64,
                    ds.folders_scanned as i64,
                    ds.bytes_analyzed as i64,
                    ds.large_files_count as i64,
                    ds.duplicate_files_count as i64
                ])
                .map_err(|e| e.to_string())?;
            }
        }

        tx.commit().map_err(|e| e.to_string())
    }

    pub fn get_scan_history(&self) -> Result<Vec<ScanSummary>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT scan_id, mode, started_at, finished_at, duration_ms, targets_json,
                        files_scanned, folders_scanned, total_bytes_analyzed,
                        duplicate_groups_count, duplicate_files_count, duplicate_recoverable_bytes,
                        large_files_count, old_files_count, temp_files_count, temp_bytes,
                        potentially_recoverable_bytes, permission_errors_count, skipped_files_count, status
                 FROM scans ORDER BY finished_at DESC LIMIT 50",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |r| {
                let targets_json: String = r.get(5)?;
                let targets: Vec<String> = serde_json::from_str(&targets_json).unwrap_or_default();
                Ok(ScanSummary {
                    scan_id: r.get(0)?,
                    mode: r.get(1)?,
                    started_at: r.get(2)?,
                    finished_at: r.get(3)?,
                    duration_ms: r.get::<_, i64>(4)? as u64,
                    targets,
                    files_scanned: r.get::<_, i64>(6)? as u64,
                    folders_scanned: r.get::<_, i64>(7)? as u64,
                    total_bytes_analyzed: r.get::<_, i64>(8)? as u64,
                    duplicate_groups_count: r.get::<_, i64>(9)? as usize,
                    duplicate_files_count: r.get::<_, i64>(10)? as usize,
                    duplicate_recoverable_bytes: r.get::<_, i64>(11)? as u64,
                    large_files_count: r.get::<_, i64>(12)? as usize,
                    old_files_count: r.get::<_, i64>(13)? as usize,
                    temp_files_count: r.get::<_, i64>(14)? as usize,
                    temp_bytes: r.get::<_, i64>(15)? as u64,
                    potentially_recoverable_bytes: r.get::<_, i64>(16)? as u64,
                    permission_errors_count: r.get::<_, i64>(17)? as usize,
                    skipped_files_count: r.get::<_, i64>(18)? as u64,
                    status: r.get(19)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for row in rows {
            list.push(row.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn get_latest_scan_result(&self) -> Result<Option<ScanResultPayload>, String> {
        let history = self.get_scan_history()?;
        if let Some(first) = history.first() {
            return self.get_scan_result_by_id(&first.scan_id);
        }
        Ok(None)
    }

    pub fn get_scan_result_by_id(&self, scan_id: &str) -> Result<Option<ScanResultPayload>, String> {
        let history = self.get_scan_history()?;
        let summary = match history.into_iter().find(|s| s.scan_id == scan_id) {
            Some(s) => s,
            None => return Ok(None),
        };

        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let mut categories = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT category, label, size_bytes, file_count FROM scan_categories WHERE scan_id = ?1")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![scan_id], |r| {
                    Ok(CategoryStat {
                        category: r.get(0)?,
                        label: r.get(1)?,
                        size_bytes: r.get::<_, i64>(2)? as u64,
                        file_count: r.get::<_, i64>(3)? as u64,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                categories.push(row.map_err(|e| e.to_string())?);
            }
        }

        let mut largest_folders = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT path, name, size_bytes, file_count, folder_count
                     FROM scan_folders WHERE scan_id = ?1 ORDER BY size_bytes DESC LIMIT 500",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![scan_id], |r| {
                    Ok(FolderStat {
                        path: r.get(0)?,
                        name: r.get(1)?,
                        size_bytes: r.get::<_, i64>(2)? as u64,
                        file_count: r.get::<_, i64>(3)? as u64,
                        folder_count: r.get::<_, i64>(4)? as u64,
                    })
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                largest_folders.push(row.map_err(|e| e.to_string())?);
            }
        }

        let load_files = |kind: &str| -> Result<Vec<FileEntry>, String> {
            let mut stmt = conn
                .prepare(
                    "SELECT id, path, name, parent_dir, extension, category, size_bytes,
                            modified_at, accessed_at, access_reliable, is_protected, hash
                     FROM scan_files WHERE scan_id = ?1 AND kind = ?2 ORDER BY size_bytes DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![scan_id, kind], |r| {
                    Ok(FileEntry {
                        id: Some(r.get(0)?),
                        path: r.get(1)?,
                        name: r.get(2)?,
                        parent_dir: r.get(3)?,
                        extension: r.get(4)?,
                        category: r.get(5)?,
                        size_bytes: r.get::<_, i64>(6)? as u64,
                        modified_at: r.get(7)?,
                        accessed_at: r.get(8)?,
                        access_reliable: r.get::<_, i64>(9)? != 0,
                        is_protected: r.get::<_, i64>(10)? != 0,
                        hash: r.get(11)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            let mut out = Vec::new();
            for row in rows {
                out.push(row.map_err(|e| e.to_string())?);
            }
            Ok(out)
        };

        let large_files = load_files("large")?;
        let old_files = load_files("old")?;

        let mut duplicate_groups = Vec::new();
        {
            let mut grp_stmt = conn
                .prepare(
                    "SELECT hash, size_bytes, copy_count, recoverable_bytes, category
                     FROM duplicate_groups WHERE scan_id = ?1 ORDER BY recoverable_bytes DESC",
                )
                .map_err(|e| e.to_string())?;
            let grp_rows = grp_stmt
                .query_map(params![scan_id], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, i64>(1)? as u64,
                        r.get::<_, i64>(2)? as usize,
                        r.get::<_, i64>(3)? as u64,
                        r.get::<_, String>(4)?,
                    ))
                })
                .map_err(|e| e.to_string())?;

            let mut file_stmt = conn
                .prepare(
                    "SELECT path, name, parent_dir, size_bytes, category, modified_at, is_protected
                     FROM duplicate_files WHERE scan_id = ?1 AND hash = ?2",
                )
                .map_err(|e| e.to_string())?;

            for grp in grp_rows {
                let (hash, size_bytes, copy_count, recoverable_bytes, category) =
                    grp.map_err(|e| e.to_string())?;
                let file_rows = file_stmt
                    .query_map(params![scan_id, &hash], |r| {
                        Ok(DuplicateFileItem {
                            path: r.get(0)?,
                            name: r.get(1)?,
                            parent_dir: r.get(2)?,
                            size_bytes: r.get::<_, i64>(3)? as u64,
                            category: r.get(4)?,
                            modified_at: r.get(5)?,
                            is_protected: r.get::<_, i64>(6)? != 0,
                        })
                    })
                    .map_err(|e| e.to_string())?;
                let mut files = Vec::new();
                for f in file_rows {
                    files.push(f.map_err(|e| e.to_string())?);
                }
                duplicate_groups.push(DuplicateGroup {
                    hash,
                    size_bytes,
                    copy_count,
                    recoverable_bytes,
                    category,
                    files,
                });
            }
        }

        let mut temp_candidates = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT path, name, parent_dir, size_bytes, modified_at, source_label
                     FROM scan_temp_candidates WHERE scan_id = ?1 ORDER BY size_bytes DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![scan_id], |r| {
                    Ok(TempCandidate {
                        path: r.get(0)?,
                        name: r.get(1)?,
                        parent_dir: r.get(2)?,
                        size_bytes: r.get::<_, i64>(3)? as u64,
                        modified_at: r.get(4)?,
                        source_label: r.get(5)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                temp_candidates.push(r.map_err(|e| e.to_string())?);
            }
        }

        let mut errors = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT path, reason, is_permission_error FROM scan_errors WHERE scan_id = ?1",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![scan_id], |r| {
                    Ok(ScanErrorItem {
                        path: r.get(0)?,
                        reason: r.get(1)?,
                        is_permission_error: r.get::<_, i64>(2)? != 0,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                errors.push(r.map_err(|e| e.to_string())?);
            }
        }

        let mut drive_stats = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT drive, files_scanned, folders_scanned, bytes_analyzed, large_files_count, duplicate_files_count
                     FROM scan_drive_stats WHERE scan_id = ?1 ORDER BY drive ASC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![scan_id], |r| {
                    Ok(DriveScanStat {
                        drive: r.get(0)?,
                        files_scanned: r.get::<_, i64>(1)? as u64,
                        folders_scanned: r.get::<_, i64>(2)? as u64,
                        bytes_analyzed: r.get::<_, i64>(3)? as u64,
                        large_files_count: r.get::<_, i64>(4)? as usize,
                        duplicate_files_count: r.get::<_, i64>(5)? as usize,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                drive_stats.push(r.map_err(|e| e.to_string())?);
            }
        }

        Ok(Some(ScanResultPayload {
            summary,
            categories,
            largest_folders,
            duplicate_groups,
            large_files,
            old_files,
            temp_candidates,
            errors,
            drive_stats,
        }))
    }

    pub fn delete_scan_history(&self, scan_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM scans WHERE scan_id = ?1", params![scan_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_indexed_folder_stats(
        &self,
        scan_id: &str,
        parent_path: &str,
    ) -> std::collections::HashMap<String, FolderStat> {
        let mut map = std::collections::HashMap::new();
        let Ok(conn) = self.conn.lock() else {
            return map;
        };
        let prefix = format!("{}%", parent_path.trim_end_matches(['\\', '/']));
        let Ok(mut stmt) = conn.prepare(
            "SELECT path, name, size_bytes, file_count, folder_count
             FROM scan_folders WHERE scan_id = ?1 AND path LIKE ?2",
        ) else {
            return map;
        };
        if let Ok(rows) = stmt.query_map(params![scan_id, prefix], |r| {
            Ok(FolderStat {
                path: r.get(0)?,
                name: r.get(1)?,
                size_bytes: r.get::<_, i64>(2)? as u64,
                file_count: r.get::<_, i64>(3)? as u64,
                folder_count: r.get::<_, i64>(4)? as u64,
            })
        }) {
            for row in rows.flatten() {
                map.insert(row.path.to_lowercase(), row);
            }
        }
        map
    }

    pub fn prune_deleted_paths(&self, deleted_paths: &[String]) -> Result<(), String> {
        if deleted_paths.is_empty() {
            return Ok(());
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        {
            let mut del_dup = tx
                .prepare("DELETE FROM duplicate_files WHERE REPLACE(LOWER(path), '/', '\\') = ?1")
                .map_err(|e| e.to_string())?;
            let mut del_scan_file = tx
                .prepare("DELETE FROM scan_files WHERE REPLACE(LOWER(path), '/', '\\') = ?1")
                .map_err(|e| e.to_string())?;
            let mut del_temp = tx
                .prepare(
                    "DELETE FROM scan_temp_candidates WHERE REPLACE(LOWER(path), '/', '\\') = ?1",
                )
                .map_err(|e| e.to_string())?;

            for p in deleted_paths {
                let norm = p.replace('/', "\\").to_lowercase();
                del_dup.execute(params![&norm]).map_err(|e| e.to_string())?;
                del_scan_file
                    .execute(params![&norm])
                    .map_err(|e| e.to_string())?;
                del_temp.execute(params![&norm]).map_err(|e| e.to_string())?;
            }
        }

        tx.execute(
            "DELETE FROM duplicate_groups
             WHERE (SELECT COUNT(*) FROM duplicate_files f
                    WHERE f.scan_id = duplicate_groups.scan_id AND f.hash = duplicate_groups.hash) <= 1",
            [],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "DELETE FROM duplicate_files
             WHERE NOT EXISTS (
                 SELECT 1 FROM duplicate_groups g
                 WHERE g.scan_id = duplicate_files.scan_id AND g.hash = duplicate_files.hash
             )",
            [],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "UPDATE duplicate_groups
             SET copy_count = (
                 SELECT COUNT(*) FROM duplicate_files f
                 WHERE f.scan_id = duplicate_groups.scan_id AND f.hash = duplicate_groups.hash
             ),
             recoverable_bytes = size_bytes * MAX(0, (
                 SELECT COUNT(*) - 1 FROM duplicate_files f
                 WHERE f.scan_id = duplicate_groups.scan_id AND f.hash = duplicate_groups.hash
             ))",
            [],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "UPDATE scans
             SET duplicate_groups_count = COALESCE((
                 SELECT COUNT(*) FROM duplicate_groups g WHERE g.scan_id = scans.scan_id
             ), 0),
             duplicate_files_count = COALESCE((
                 SELECT SUM(copy_count) FROM duplicate_groups g WHERE g.scan_id = scans.scan_id
             ), 0),
             duplicate_recoverable_bytes = COALESCE((
                 SELECT SUM(recoverable_bytes) FROM duplicate_groups g WHERE g.scan_id = scans.scan_id
             ), 0),
             potentially_recoverable_bytes = COALESCE((
                 SELECT SUM(recoverable_bytes) FROM duplicate_groups g WHERE g.scan_id = scans.scan_id
             ), 0) + temp_bytes",
            [],
        )
        .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn record_cleanup(
        &self,
        source: &str,
        permanent: bool,
        files_deleted: usize,
        files_failed: usize,
        reclaimed_bytes: u64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        conn.execute(
            "INSERT INTO cleanup_history (executed_at, source, permanent, files_deleted, files_failed, reclaimed_bytes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                now,
                source,
                permanent as i64,
                files_deleted as i64,
                files_failed as i64,
                reclaimed_bytes as i64
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_cleanup_history(&self) -> Result<Vec<CleanupHistoryRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, executed_at, source, permanent, files_deleted, files_failed, reclaimed_bytes
                 FROM cleanup_history ORDER BY executed_at DESC LIMIT 100",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(CleanupHistoryRecord {
                    id: r.get(0)?,
                    executed_at: r.get(1)?,
                    source: r.get(2)?,
                    permanent: r.get::<_, i64>(3)? != 0,
                    files_deleted: r.get::<_, i64>(4)? as usize,
                    files_failed: r.get::<_, i64>(5)? as usize,
                    reclaimed_bytes: r.get::<_, i64>(6)? as u64,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }
}

