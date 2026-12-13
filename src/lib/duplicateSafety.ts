import type { DuplicateFileItem, DuplicateGroup } from "@/types/storage";

const PROTECTED_PATH_FRAGMENTS = [
  "\\windows\\",
  "\\windows.old\\",
  "\\windowsapps\\",
  "\\wpsystem\\",
  "\\wudownloadcache\\",
  "\\deliveryoptimization\\",
  "\\program files\\",
  "\\program files (x86)\\",
  "\\programdata\\",
  "\\$recycle.bin\\",
  "\\system volume information\\",
  "\\$sysreset\\",
  "\\$winreagent\\",
  "\\config.msi\\",
  "\\recovery\\",
  "\\boot\\",
  "\\efi\\",
  "\\drivers\\",
  "\\driverstore\\",
  "\\system32\\",
  "\\syswow64\\",
  "\\winsxs\\",
  "\\amd\\",
  "\\nvidia\\",
  "\\intel\\",
  "\\storagex\\",
  "\\storagexdata\\",
  "\\appdata\\local\\microsoft\\",
  "\\appdata\\roaming\\microsoft\\",
  "\\appdata\\local\\packages\\",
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

const CRITICAL_FILE_NAMES = new Set([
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

/**
 * Returns true if the path belongs to Windows system directories, hardware drivers,
 * or protected application/runtime binaries that must never be counted or deleted as duplicates.
 */
export function isDriverOrSystemPath(
  rawPath: string,
  isProtectedFlag = false
): boolean {
  if (isProtectedFlag) return true;
  if (!rawPath) return true;

  const normalized = rawPath.replace(/\//g, "\\").toLowerCase();
  if (normalized.length <= 3 && normalized.endsWith(":\\")) {
    return true;
  }

  for (const frag of PROTECTED_PATH_FRAGMENTS) {
    if (
      normalized.includes(frag) ||
      normalized.endsWith(frag.slice(0, -1))
    ) {
      return true;
    }
  }

  const fileName = normalized.split("\\").pop() ?? "";
  if (CRITICAL_FILE_NAMES.has(fileName)) {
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

export interface SafeDuplicateSurplusItem {
  path: string;
  name: string;
  sizeBytes: number;
  category: DuplicateFileItem["category"];
}

export interface SafeDuplicateSummary {
  safeGroups: DuplicateGroup[];
  surplusFiles: SafeDuplicateSurplusItem[];
  surplusCount: number;
  totalRecoverableBytes: number;
  excludedFilesCount: number;
}

/**
 * Filters duplicate groups so Windows system files and device drivers are excluded,
 * recounts safe duplicate groups, and picks surplus copies while always keeping 1 original copy.
 */
export function getSafeDuplicateSummary(
  groups: DuplicateGroup[] | null | undefined
): SafeDuplicateSummary {
  if (!groups || groups.length === 0) {
    return {
      safeGroups: [],
      surplusFiles: [],
      surplusCount: 0,
      totalRecoverableBytes: 0,
      excludedFilesCount: 0,
    };
  }

  const safeGroups: DuplicateGroup[] = [];
  const surplusFiles: SafeDuplicateSurplusItem[] = [];
  let totalRecoverableBytes = 0;
  let excludedFilesCount = 0;

  for (const group of groups) {
    const safeFiles: DuplicateFileItem[] = [];
    for (const file of group.files) {
      if (isDriverOrSystemPath(file.path, file.isProtected)) {
        excludedFilesCount += 1;
      } else {
        safeFiles.push(file);
      }
    }

    if (safeFiles.length < 2) {
      continue;
    }

    const recoverableBytes = group.sizeBytes * (safeFiles.length - 1);
    safeGroups.push({
      ...group,
      files: safeFiles,
      copyCount: safeFiles.length,
      recoverableBytes,
    });

    // Preserve earliest-modified copy as original; mark all remaining safe copies as surplus
    const sorted = [...safeFiles].sort((a, b) => a.modifiedAt - b.modifiedAt);
    for (const duplicateCopy of sorted.slice(1)) {
      surplusFiles.push({
        path: duplicateCopy.path,
        name: duplicateCopy.name,
        sizeBytes: duplicateCopy.sizeBytes,
        category: duplicateCopy.category,
      });
    }
    totalRecoverableBytes += recoverableBytes;
  }

  return {
    safeGroups,
    surplusFiles,
    surplusCount: surplusFiles.length,
    totalRecoverableBytes,
    excludedFilesCount,
  };
}
