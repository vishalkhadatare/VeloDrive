use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use storagex_lib::db::Database;
use storagex_lib::deleter::delete_files;
use storagex_lib::drives::{check_permissions, get_default_locations, list_drives};
use storagex_lib::hasher::{compute_full_hash, find_duplicates};
use storagex_lib::models::{AppSettings, CustomScanConfig, DeletionRequest, FileEntry};
use storagex_lib::safety::{is_protected_path, validate_deletable_path};
use storagex_lib::scanner::{run_scan_blocking, ScanControl};

fn create_test_file(dir: &std::path::Path, rel: &str, data: &[u8]) -> PathBuf {
    let p = dir.join(rel);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    let mut f = File::create(&p).unwrap();
    f.write_all(data).unwrap();
    p
}

#[test]
fn test_scanning_and_folder_aggregation() {
    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    create_test_file(tmp.path(), "docs/readme.txt", b"hello world");
    create_test_file(tmp.path(), "images/photo.png", &vec![1u8; 4096]);
    create_test_file(tmp.path(), "excluded/secret.txt", &vec![9u8; 8192]);

    let excluded = tmp.path().join("excluded").to_string_lossy().to_string();
    let cfg = CustomScanConfig {
        targets: vec![tmp.path().to_string_lossy().to_string()],
        categories: vec![],
        min_file_size_bytes: 0,
        large_file_threshold_bytes: 2048,
        old_file_days_threshold: 30,
        min_duplicate_size_bytes: 1,
        exclusions: vec![excluded],
        max_concurrency: 2,
        compute_duplicates: true,
    };

    let ctrl = Arc::new(ScanControl::new());
    let res = run_scan_blocking(
        "scan-test-1".to_string(),
        "custom".to_string(),
        cfg,
        1024,
        ctrl,
        None,
        |_| {},
    );

    assert_eq!(res.summary.status, "completed");
    assert_eq!(res.summary.files_scanned, 2);
    assert_eq!(res.summary.total_bytes_analyzed, 11 + 4096);
    assert_eq!(res.large_files.len(), 1);
    assert_eq!(res.large_files[0].name, "photo.png");
    assert!(res.largest_folders.iter().any(|f| f.name == "images" && f.size_bytes == 4096));
}

#[test]
fn test_duplicate_detection_and_hash_verification() {
    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    let payload_a = vec![b'A'; 128 * 1024];
    let mut payload_b = vec![b'A'; 128 * 1024];
    payload_b[65_000] = b'B';

    let f1 = create_test_file(tmp.path(), "a/copy1.bin", &payload_a);
    let f2 = create_test_file(tmp.path(), "b/copy2.bin", &payload_a);
    let f3 = create_test_file(tmp.path(), "c/copy1.bin", &payload_b);

    let make_entry = |p: &PathBuf| FileEntry {
        id: None,
        path: p.to_string_lossy().to_string(),
        name: p.file_name().unwrap().to_string_lossy().to_string(),
        parent_dir: p.parent().unwrap().to_string_lossy().to_string(),
        extension: "bin".to_string(),
        category: "other".to_string(),
        size_bytes: 128 * 1024,
        modified_at: 1_700_000_000,
        accessed_at: None,
        access_reliable: false,
        is_protected: false,
        hash: None,
    };

    let entries = vec![make_entry(&f1), make_entry(&f2), make_entry(&f3)];
    let cancel = AtomicBool::new(false);
    let groups = find_duplicates(&entries, 1024, 65_536, 2, None, &cancel);

    assert_eq!(groups.len(), 1);
    assert_eq!(groups[0].copy_count, 2);
    assert_eq!(groups[0].recoverable_bytes, 128 * 1024);

    let expected_hash = compute_full_hash(&f1, &cancel).unwrap();
    assert_eq!(groups[0].hash, expected_hash);
}

#[test]
fn test_large_and_old_file_detection() {
    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    let small = create_test_file(tmp.path(), "small.txt", b"tiny");
    let big = create_test_file(tmp.path(), "big.iso", &vec![7u8; 16_384]);

    assert!(small.exists() && big.exists());

    let cfg = CustomScanConfig {
        targets: vec![tmp.path().to_string_lossy().to_string()],
        categories: vec![],
        min_file_size_bytes: 0,
        large_file_threshold_bytes: 10_000,
        old_file_days_threshold: 0,
        min_duplicate_size_bytes: 1024,
        exclusions: vec![],
        max_concurrency: 2,
        compute_duplicates: false,
    };

    let res = run_scan_blocking(
        "scan-large-old".to_string(),
        "custom".to_string(),
        cfg,
        65_536,
        Arc::new(ScanControl::new()),
        None,
        |_| {},
    );

    assert_eq!(res.large_files.len(), 1);
    assert_eq!(res.large_files[0].name, "big.iso");
    assert_eq!(res.old_files.len(), 2);
}

#[test]
fn test_protected_folders_and_path_traversal_guards() {
    assert!(is_protected_path(std::path::Path::new("C:\\Windows\\System32\\cmd.exe")));
    assert!(is_protected_path(std::path::Path::new("C:\\Program Files\\App\\app.exe")));
    assert!(is_protected_path(std::path::Path::new("C:\\$Recycle.Bin\\item")));
    assert!(is_protected_path(std::path::Path::new("D:\\Projects\\repo\\.git\\config")));
    assert!(is_protected_path(std::path::Path::new("D:\\Data\\users.sqlite")));

    assert!(validate_deletable_path("C:\\Windows\\notepad.exe").is_err());
    assert!(validate_deletable_path("C:\\temp\\..\\Windows\\notepad.exe").is_err());
    assert!(validate_deletable_path("relative\\file.txt").is_err());
}

#[test]
fn test_permissions_and_drives_detection() {
    let drives = list_drives();
    assert!(!drives.is_empty());

    let defaults = get_default_locations();
    for drv in drives.iter().filter(|d| d.accessible) {
        assert!(
            defaults.contains(&drv.mount_point),
            "default locations {:?} should include accessible drive {}",
            defaults,
            drv.mount_point
        );
    }

    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    let missing = tmp.path().join("does_not_exist");
    let checks = check_permissions(&[
        tmp.path().to_string_lossy().to_string(),
        missing.to_string_lossy().to_string(),
    ]);

    assert_eq!(checks.len(), 2);
    assert!(checks[0].readable);
    assert!(!checks[1].readable);
}

#[test]
fn test_safe_deletion_permanent_and_recycle_bin_on_temp_files() {
    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    let db_path = tmp.path().join("test.db");
    let db = Database::open(&db_path).unwrap();

    let f_perm = create_test_file(tmp.path(), "delete_me_perm.txt", b"permanent-test-data");
    let f_bin = create_test_file(tmp.path(), "delete_me_bin.txt", b"recycle-bin-test-data");

    let res_perm = delete_files(
        &DeletionRequest {
            paths: vec![
                f_perm.to_string_lossy().to_string(),
                "C:\\Windows\\System32\\kernel32.dll".to_string(),
            ],
            permanent: true,
            source: "unit-test".to_string(),
        },
        Some(&db),
    );
    assert_eq!(res_perm.succeeded_count, 1);
    assert_eq!(res_perm.failed_count, 1);
    assert_eq!(res_perm.reclaimed_bytes, 19);
    assert!(!f_perm.exists());

    let res_bin = delete_files(
        &DeletionRequest {
            paths: vec![f_bin.to_string_lossy().to_string()],
            permanent: false,
            source: "unit-test-recycle".to_string(),
        },
        Some(&db),
    );
    assert_eq!(res_bin.succeeded_count, 1);
    assert!(!f_bin.exists());

    let history = db.get_cleanup_history().unwrap();
    assert_eq!(history.len(), 2);
}

#[test]
fn test_scan_cancellation() {
    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    for i in 0..20 {
        create_test_file(tmp.path(), &format!("sub_{i}/file.txt"), b"data");
    }

    let ctrl = Arc::new(ScanControl::new());
    ctrl.cancel();

    let cfg = CustomScanConfig {
        targets: vec![tmp.path().to_string_lossy().to_string()],
        categories: vec![],
        min_file_size_bytes: 0,
        large_file_threshold_bytes: 1024,
        old_file_days_threshold: 90,
        min_duplicate_size_bytes: 1024,
        exclusions: vec![],
        max_concurrency: 2,
        compute_duplicates: true,
    };

    let res = run_scan_blocking(
        "scan-cancel".to_string(),
        "custom".to_string(),
        cfg,
        65_536,
        ctrl,
        None,
        |_| {},
    );
    assert_eq!(res.summary.status, "cancelled");
}

#[test]
fn test_sqlite_persistence_and_hash_cache() {
    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    let db = Database::open(&tmp.path().join("storagex.db")).unwrap();

    let mut settings = AppSettings::default();
    settings.theme = "light".to_string();
    settings.max_concurrency = 8;
    db.save_settings(&settings).unwrap();

    let loaded = db.get_settings().unwrap();
    assert_eq!(loaded.theme, "light");
    assert_eq!(loaded.max_concurrency, 8);

    db.put_cached_hashes(&[(
        "D:\\sample\\a.bin".to_string(),
        4096,
        1_700_000_000,
        "abc123hash".to_string(),
    )])
    .unwrap();

    assert_eq!(
        db.get_cached_hash("D:\\sample\\a.bin", 4096, 1_700_000_000),
        Some("abc123hash".to_string())
    );
    assert_eq!(
        db.get_cached_hash("D:\\sample\\a.bin", 4097, 1_700_000_000),
        None
    );

    let scan_root = tmp.path().join("scan_root");
    let file_a = create_test_file(&scan_root, "x.bin", b"12345");
    let cfg = CustomScanConfig {
        targets: vec![scan_root.to_string_lossy().to_string()],
        categories: vec![],
        min_file_size_bytes: 0,
        large_file_threshold_bytes: 1,
        old_file_days_threshold: 30,
        min_duplicate_size_bytes: 1,
        exclusions: vec![],
        max_concurrency: 2,
        compute_duplicates: false,
    };
    let payload = run_scan_blocking(
        "scan-sqlite-1".to_string(),
        "quick".to_string(),
        cfg,
        65_536,
        Arc::new(ScanControl::new()),
        Some(&db),
        |_| {},
    );
    assert!(file_a.exists());
    db.save_scan_result(&payload).unwrap();

    let latest = db.get_latest_scan_result().unwrap().unwrap();
    assert_eq!(latest.summary.scan_id, "scan-sqlite-1");
    assert_eq!(latest.drive_stats.len(), 1);
    assert_eq!(latest.drive_stats[0].drive, "D:\\");
    assert_eq!(latest.drive_stats[0].files_scanned, 1);
    assert_eq!(latest.drive_stats[0].bytes_analyzed, 5);

    db.delete_scan_history("scan-sqlite-1").unwrap();
    assert!(db.get_scan_history().unwrap().is_empty());
}

#[test]
fn test_driver_system_exclusions_and_batch_delete_pruning() {
    use std::path::Path;

    assert!(is_protected_path(Path::new("C:\\Windows\\System32\\drivers\\disk.sys")));
    assert!(is_protected_path(Path::new("C:\\Drivers\\Realtek\\hd_audio.inf")));
    assert!(is_protected_path(Path::new("C:\\AMD\\Chipset\\setup.exe")));
    assert!(is_protected_path(Path::new("C:\\NVIDIA\\Display\\nvlddmkm.cat")));
    assert!(is_protected_path(Path::new("D:\\SomeApp\\runtime.dll")));
    assert!(is_protected_path(Path::new(
        "C:\\Users\\alice\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe"
    )));
    assert!(!is_protected_path(Path::new("D:\\Photos\\vacation_copy.jpg")));

    let tmp = tempfile::tempdir_in("D:\\toolchains\\tmp").unwrap();
    let db = Database::open(&tmp.path().join("storagex.db")).unwrap();

    let scan_root = tmp.path().join("dup_sandbox");
    let user_bytes = vec![42u8; 4096];
    let keep = create_test_file(&scan_root, "user/report_orig.txt", &user_bytes);
    let dup1 = create_test_file(&scan_root, "user/report_copy1.txt", &user_bytes);
    let dup2 = create_test_file(&scan_root, "user/report_copy2.txt", &user_bytes);

    let drv_bytes = vec![77u8; 4096];
    let _sys1 = create_test_file(&scan_root, "drivers/net_a.sys", &drv_bytes);
    let _sys2 = create_test_file(&scan_root, "drivers/net_b.sys", &drv_bytes);
    let _inf1 = create_test_file(&scan_root, "drivers/oem_a.inf", &drv_bytes);
    let _inf2 = create_test_file(&scan_root, "drivers/oem_b.inf", &drv_bytes);
    let _dll1 = create_test_file(&scan_root, "bin/lib_a.dll", &drv_bytes);
    let _dll2 = create_test_file(&scan_root, "bin/lib_b.dll", &drv_bytes);

    let cfg = CustomScanConfig {
        targets: vec![scan_root.to_string_lossy().to_string()],
        categories: vec![],
        min_file_size_bytes: 0,
        large_file_threshold_bytes: 1024 * 1024,
        old_file_days_threshold: 30,
        min_duplicate_size_bytes: 100,
        exclusions: vec![],
        max_concurrency: 2,
        compute_duplicates: true,
    };

    let payload = run_scan_blocking(
        "scan-dup-safe-1".to_string(),
        "quick".to_string(),
        cfg,
        65_536,
        Arc::new(ScanControl::new()),
        Some(&db),
        |_| {},
    );
    db.save_scan_result(&payload).unwrap();

    // Only the user .txt duplicate group should appear; all .sys/.inf/.dll driver items must be excluded
    assert_eq!(payload.duplicate_groups.len(), 1);
    assert_eq!(payload.duplicate_groups[0].copy_count, 3);
    assert_eq!(payload.summary.duplicate_files_count, 3);
    assert_eq!(payload.summary.duplicate_recoverable_bytes, 8192);

    // Delete the 2 surplus copies while preserving original copy
    let del_res = delete_files(
        &DeletionRequest {
            paths: vec![
                dup1.to_string_lossy().to_string(),
                dup2.to_string_lossy().to_string(),
            ],
            permanent: true,
            source: "duplicate-finder".to_string(),
        },
        Some(&db),
    );
    assert_eq!(del_res.succeeded_count, 2);
    assert_eq!(del_res.failed_count, 0);
    assert!(keep.exists());
    assert!(!dup1.exists());
    assert!(!dup2.exists());

    // Verify SQLite DB pruned deleted paths and removed resolved duplicate group
    let after = db.get_latest_scan_result().unwrap().unwrap();
    assert!(
        after.duplicate_groups.is_empty(),
        "remaining duplicate groups: {:?}",
        after.duplicate_groups
    );
    assert_eq!(after.summary.duplicate_files_count, 0);
}
