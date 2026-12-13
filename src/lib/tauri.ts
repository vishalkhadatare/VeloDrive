import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import type {
  AppSettings,
  CleanupHistoryRecord,
  CustomScanConfig,
  DeletionRequest,
  DeletionResult,
  DriveInfo,
  FolderContents,
  PermissionCheckResult,
  QuickScanConfig,
  ScanProgressEvent,
  ScanResultPayload,
  ScanSummary,
  TempCandidate,
} from "@/types/storage";

export const api = {
  getDrives: () => invoke<DriveInfo[]>("get_drives"),
  getDefaultLocations: () => invoke<string[]>("get_default_locations"),
  checkPermissions: (paths: string[]) =>
    invoke<PermissionCheckResult[]>("check_permissions", { paths }),
  isElevated: () => invoke<boolean>("is_elevated"),
  requestElevation: () => invoke<boolean>("request_elevation"),

  startQuickScan: (config: QuickScanConfig) =>
    invoke<string>("start_quick_scan", { config }),
  startDeepScan: (config: CustomScanConfig) =>
    invoke<string>("start_deep_scan", { config }),
  startCustomScan: (config: CustomScanConfig) =>
    invoke<string>("start_custom_scan", { config }),
  pauseScan: (scanId: string) => invoke<void>("pause_scan", { scanId }),
  resumeScan: (scanId: string) => invoke<void>("resume_scan", { scanId }),
  cancelScan: (scanId: string) => invoke<void>("cancel_scan", { scanId }),

  getLatestScanResult: () =>
    invoke<ScanResultPayload | null>("get_latest_scan_result"),
  getScanResultById: (scanId: string) =>
    invoke<ScanResultPayload | null>("get_scan_result_by_id", { scanId }),
  getScanHistory: () => invoke<ScanSummary[]>("get_scan_history"),
  deleteScanHistory: (scanId: string) =>
    invoke<void>("delete_scan_history", { scanId }),

  getFolderContents: (path: string, scanId?: string) =>
    invoke<FolderContents>("get_folder_contents", { path, scanId }),

  getTempCandidates: () => invoke<TempCandidate[]>("get_temp_candidates"),
  getRecycleBinStats: () =>
    invoke<{ itemCount: number; totalBytes: number }>("get_recycle_bin_stats"),
  emptyRecycleBin: () => invoke<DeletionResult>("empty_recycle_bin"),

  deleteFiles: (request: DeletionRequest) =>
    invoke<DeletionResult>("delete_files", { request }),
  getCleanupHistory: () =>
    invoke<CleanupHistoryRecord[]>("get_cleanup_history"),

  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_settings", { settings }),

  getFilePreview: (path: string) =>
    invoke<{ kind: "text" | "binary" | "image" | "unavailable"; content: string; sizeBytes: number }>(
      "get_file_preview",
      { path }
    ),

  pickFolder: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Select Folder to Scan",
    });
    return typeof selected === "string" ? selected : null;
  },

  revealInExplorer: async (path: string) => {
    await revealItemInDir(path);
  },

  openFile: async (path: string) => {
    await openPath(path);
  },

  onScanProgress: (cb: (event: ScanProgressEvent) => void): Promise<UnlistenFn> =>
    listen<ScanProgressEvent>("scan-progress", (e) => cb(e.payload)),

  onScanComplete: (cb: (result: ScanResultPayload) => void): Promise<UnlistenFn> =>
    listen<ScanResultPayload>("scan-complete", (e) => cb(e.payload)),

  onScanFailed: (cb: (payload: { scanId: string; error: string }) => void): Promise<UnlistenFn> =>
    listen<{ scanId: string; error: string }>("scan-failed", (e) => cb(e.payload)),
};
