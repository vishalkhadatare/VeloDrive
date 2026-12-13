use std::fs;
use std::path::{Component, Path, PathBuf};

#[cfg(windows)]
use std::os::windows::fs::MetadataExt;

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

/// Fast in-memory check on an already-fetched `Metadata` handle so we avoid a second syscall.
pub fn is_metadata_reparse_or_symlink(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return true;
        }
    }
    false
}

/// Returns true if the path is a symbolic link or Windows reparse point (junction/mount point).
pub fn is_reparse_or_symlink(path: &Path) -> bool {
    match fs::symlink_metadata(path) {
        Ok(meta) => is_metadata_reparse_or_symlink(&meta),
        Err(_) => true,
    }
}

/// Checks whether a path resides in a critical Windows directory, OS root file,
/// active repository metadata, or database that should never be casually deleted.
pub fn is_protected_path(path: &Path) -> bool {
    let normalized = path
        .to_string_lossy()
        .replace('/', "\\")
        .to_lowercase();

    if normalized.len() <= 3 && normalized.ends_with(":\\") {
        return true;
    }

    let protected_prefixes = [
        "\\windows\\",
        "\\windows",
        "\\windows.old\\",
        "\\windows.old",
        "\\windowsapps\\",
        "\\wpsystem\\",
        "\\wudownloadcache\\",
        "\\deliveryoptimization\\",
        "\\program files\\",
        "\\program files (x86)\\",
        "\\programdata\\",
        "\\$recycle.bin",
        "\\system volume information",
        "\\$sysreset",
        "\\$winreagent",
        "\\config.msi",
        "\\recovery\\",
        "\\boot\\",
        "\\efi\\",
        "\\drivers\\",
        "\\amd\\",
        "\\nvidia\\",
        "\\intel\\",
        "\\storagex\\",
        "\\storagexdata\\",
    ];

    let without_drive = if normalized.len() >= 2 && normalized.as_bytes()[1] == b':' {
        &normalized[2..]
    } else {
        normalized.as_str()
    };

    for prefix in protected_prefixes {
        if without_drive == prefix.trim_end_matches('\\') || without_drive.starts_with(prefix) {
            return true;
        }
    }

    let protected_segments = [
        "\\driverstore\\",
        "\\system32\\drivers\\",
        "\\syswow64\\drivers\\",
        "\\windows\\system32\\",
        "\\windows\\syswow64\\",
        "\\windows\\winsxs\\",
        "\\appdata\\local\\microsoft\\windowsapps\\",
        "\\appdata\\local\\packages\\",
        "\\appdata\\local\\microsoft\\",
        "\\appdata\\roaming\\microsoft\\",
        "\\toolchains\\cargo\\",
        "\\toolchains\\rustup\\",
        "\\toolchains\\mingw64\\",
        "\\toolchains\\localappdata\\",
        "\\.cargo\\",
        "\\.rustup\\",
        "\\mingw64\\",
        "\\node_modules\\",
        "\\.vscode\\",
        "\\.nuget\\",
        "\\.gradle\\",
        "\\.venv\\",
        "\\.git\\",
    ];
    for segment in protected_segments {
        if normalized.contains(segment) || normalized.ends_with(segment.trim_end_matches('\\')) {
            return true;
        }
    }

    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    let critical_files = [
        "pagefile.sys",
        "hiberfil.sys",
        "swapfile.sys",
        "bootmgr",
        "ntuser.dat",
        "ntldr",
        "storagex.db",
        "storagex.db-wal",
        "storagex.db-shm",
    ];
    if critical_files.contains(&file_name.as_str()) {
        return true;
    }

    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        let ext_lower = ext.to_lowercase();
        if matches!(
            ext_lower.as_str(),
            "sys"
                | "drv"
                | "inf"
                | "cat"
                | "pnf"
                | "dll"
                | "ocx"
                | "cpl"
                | "mui"
                | "efi"
                | "msc"
                | "nls"
                | "wim"
                | "esd"
                | "ax"
                | "sdb"
                | "sqlite"
                | "sqlite3"
                | "db"
                | "a"
                | "lib"
                | "rlib"
                | "o"
                | "pdb"
                | "pyd"
                | "node"
        ) {
            return true;
        }
    }

    false
}

/// Validates that a file path is safe to delete:
/// - No `..` path traversal components
/// - Exists and is a regular file (never directory, never drive root)
/// - Not a symbolic link or Windows reparse point
/// - Not a protected Windows/system/database path
pub fn validate_deletable_path(raw_path: &str) -> Result<PathBuf, String> {
    if raw_path.trim().is_empty() {
        return Err("Empty path provided".to_string());
    }

    let path = PathBuf::from(raw_path);
    for comp in path.components() {
        if matches!(comp, Component::ParentDir) {
            return Err("Path traversal ('..') is not permitted".to_string());
        }
    }

    if !path.is_absolute() {
        return Err("Only absolute file paths can be deleted".to_string());
    }

    if is_protected_path(&path) {
        return Err("Protected system or application file cannot be deleted".to_string());
    }

    let meta = fs::symlink_metadata(&path)
        .map_err(|e| format!("Unable to inspect file metadata: {e}"))?;

    if meta.file_type().is_symlink() {
        return Err("Symbolic links cannot be deleted for safety".to_string());
    }

    #[cfg(windows)]
    {
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return Err("Windows reparse points cannot be deleted for safety".to_string());
        }
    }

    if !meta.is_file() {
        return Err("Only regular files can be deleted".to_string());
    }

    let parent = path
        .parent()
        .ok_or_else(|| "File has no parent directory".to_string())?;
    let canon_parent = fs::canonicalize(parent)
        .map_err(|e| format!("Failed to canonicalize parent directory: {e}"))?;
    let file_name = path
        .file_name()
        .ok_or_else(|| "Invalid file name".to_string())?;
    let resolved = canon_parent.join(file_name);

    if is_protected_path(&resolved) {
        return Err("Resolved path points to a protected location".to_string());
    }

    Ok(path)
}

pub fn normalize_exclusions(exclusions: &[String]) -> Vec<String> {
    exclusions
        .iter()
        .map(|ex| ex.trim().replace('/', "\\").trim_end_matches('\\').to_lowercase())
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn is_excluded_normalized(path: &Path, norm_exclusions: &[String]) -> bool {
    if norm_exclusions.is_empty() {
        return false;
    }
    let norm = path.to_string_lossy().replace('/', "\\").to_lowercase();
    for ex_norm in norm_exclusions {
        if norm == *ex_norm
            || (norm.len() > ex_norm.len()
                && norm.starts_with(ex_norm.as_str())
                && norm.as_bytes()[ex_norm.len()] == b'\\')
        {
            return true;
        }
    }
    false
}

pub fn is_excluded(path: &Path, exclusions: &[String]) -> bool {
    let norm_list = normalize_exclusions(exclusions);
    is_excluded_normalized(path, &norm_list)
}

pub fn classify_category(ext: &str, path_lower: &str) -> &'static str {
    let ext_lower = ext.to_lowercase();

    if path_lower.contains("\\appdata\\local\\temp\\")
        || path_lower.contains("\\windows\\temp\\")
        || matches!(ext_lower.as_str(), "tmp" | "temp" | "bak" | "old" | "dmp" | "chk")
    {
        return "temporary";
    }

    match ext_lower.as_str() {
        "jpg" | "jpeg" | "png" | "gif" | "bmp" | "webp" | "svg" | "ico" | "tif" | "tiff"
        | "heic" | "raw" | "cr2" | "nef" | "psd" => "images",

        "mp4" | "mkv" | "avi" | "mov" | "wmv" | "flv" | "webm" | "m4v" | "mpg" | "mpeg"
        | "3gp" => "videos",

        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "rtf"
        | "csv" | "odt" | "ods" | "odp" | "epub" | "json" | "xml" | "yaml" | "yml" => "documents",

        "mp3" | "wav" | "flac" | "aac" | "ogg" | "wma" | "m4a" | "opus" | "aiff" => "audio",

        "exe" | "msi" | "msix" | "appx" | "bat" | "cmd" | "ps1" | "dll" | "sys" | "apk"
        | "dmg" | "deb" | "rpm" => "applications",

        "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "iso" | "cab" => "archives",

        _ => "other",
    }
}

pub fn category_label(category: &str) -> &'static str {
    match category {
        "images" => "Images",
        "videos" => "Videos",
        "documents" => "Documents",
        "audio" => "Audio",
        "applications" => "Applications & Installers",
        "archives" => "Archives",
        "temporary" => "Temporary Files",
        _ => "Other",
    }
}
