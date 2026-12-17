import fs from "node:fs";
import path from "node:path";

const PROTECTED_PREFIXES = [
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

const PROTECTED_SEGMENTS = [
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

const CRITICAL_FILES = new Set([
  "pagefile.sys",
  "hiberfil.sys",
  "swapfile.sys",
  "bootmgr",
  "ntuser.dat",
  "ntldr",
  "storagex.db",
  "storagex.db-wal",
  "storagex.db-shm",
]);

const PROTECTED_EXTENSIONS = new Set([
  "sys",
  "drv",
  "inf",
  "cat",
  "pnf",
  "dll",
  "ocx",
  "cpl",
  "mui",
  "efi",
  "msc",
  "nls",
  "wim",
  "esd",
  "ax",
  "sdb",
  "sqlite",
  "sqlite3",
  "db",
  "a",
  "lib",
  "rlib",
  "o",
  "pdb",
  "pyd",
  "node",
]);

/**
 * Checks whether a path belongs to Windows system directories, drivers, critical runtime files,
 * or protected toolchains that must never be exposed for duplicate deletion.
 */
export function isProtectedPath(targetPath) {
  if (!targetPath) return true;
  const normalized = targetPath.replace(/\//g, "\\").toLowerCase();

  if (normalized.length <= 3 && normalized.endsWith(":\\")) {
    return true;
  }
  if (normalized === "/") {
    return true;
  }

  const withoutDrive =
    normalized.length >= 2 && normalized[1] === ":"
      ? normalized.slice(2)
      : normalized;

  for (const prefix of PROTECTED_PREFIXES) {
    const cleanPrefix = prefix.endsWith("\\") ? prefix.slice(0, -1) : prefix;
    if (withoutDrive === cleanPrefix || withoutDrive.startsWith(prefix)) {
      return true;
    }
  }

  for (const seg of PROTECTED_SEGMENTS) {
    const trimmed = seg.slice(0, -1);
    if (normalized.includes(seg) || normalized.endsWith(trimmed)) {
      return true;
    }
  }

  const fileName = normalized.split("\\").pop() || "";
  if (CRITICAL_FILES.has(fileName)) {
    return true;
  }

  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx > 0 && dotIdx < fileName.length - 1) {
    const ext = fileName.slice(dotIdx + 1);
    if (PROTECTED_EXTENSIONS.has(ext)) {
      return true;
    }
  }

  return false;
}

/**
 * Validates that a file path is safe to delete:
 * - No `..` path traversal
 * - Absolute path, regular file (not directory or symlink)
 * - Not inside a protected OS, driver, or toolchain path
 */
export function validateDeletablePath(rawPath) {
  if (!rawPath || typeof rawPath !== "string" || !rawPath.trim()) {
    throw new Error("Empty file path");
  }

  const rawNorm = rawPath.replace(/\//g, "\\");
  const rawParts = rawNorm.split("\\");
  if (rawParts.includes("..")) {
    throw new Error("Path traversal ('..') is blocked");
  }

  if (!path.isAbsolute(rawPath)) {
    throw new Error("Relative file paths are not allowed");
  }

  const resolved = path.resolve(rawPath);
  if (isProtectedPath(resolved)) {
    throw new Error("Protected Windows system, driver, or critical file cannot be deleted");
  }

  let stat;
  try {
    stat = fs.lstatSync(resolved);
  } catch (err) {
    throw new Error(`File does not exist or is inaccessible: ${err.message}`);
  }

  if (stat.isSymbolicLink()) {
    throw new Error("Symbolic links and junctions are blocked during deletion");
  }

  if (!stat.isFile()) {
    throw new Error("Only regular files can be deleted individually");
  }

  return resolved;
}

export function normalizeExclusions(exclusions = []) {
  return exclusions
    .map((e) => String(e).trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase())
    .filter(Boolean);
}

export function isExcludedNormalized(dirPath, normExclusions) {
  const norm = dirPath.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  return normExclusions.some((ex) => norm === ex || norm.startsWith(`${ex}\\`));
}

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "heic", "ico", "tiff", "raw", "avif"]);
const VIDEO_EXTS = new Set(["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "mpeg", "mpg", "3gp"]);
const DOC_EXTS = new Set(["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "rtf", "odt", "json", "xml", "yaml", "yml", "log"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "flac", "aac", "ogg", "m4a", "wma", "opus", "aiff"]);
const APP_EXTS = new Set(["exe", "msi", "msix", "appx", "bat", "cmd", "ps1", "lnk", "jar", "apk", "dmg", "deb"]);
const ARCHIVE_EXTS = new Set(["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso", "cab"]);
const TEMP_EXTS = new Set(["tmp", "temp", "bak", "old", "dmp", "cache", "chk"]);

export function classifyCategory(ext, pathLower = "") {
  if (IMAGE_EXTS.has(ext)) return "images";
  if (VIDEO_EXTS.has(ext)) return "videos";
  if (DOC_EXTS.has(ext)) return "documents";
  if (AUDIO_EXTS.has(ext)) return "audio";
  if (APP_EXTS.has(ext)) return "applications";
  if (ARCHIVE_EXTS.has(ext)) return "archives";
  if (TEMP_EXTS.has(ext) || pathLower.includes("\\temp\\") || pathLower.includes("\\crashdumps\\")) {
    return "temporary";
  }
  return "other";
}

export function categoryLabel(category) {
  switch (category) {
    case "images": return "Images";
    case "videos": return "Videos";
    case "documents": return "Documents";
    case "audio": return "Audio";
    case "applications": return "Applications & Installers";
    case "archives": return "Archives";
    case "temporary": return "Temporary Files";
    default: return "Other";
  }
}
