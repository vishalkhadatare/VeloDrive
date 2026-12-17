import { describe, expect, it, vi } from "vitest";
import { api } from "../lib/tauri";
import { formatBytes, formatDuration, formatNumber } from "../lib/utils";
import { useStorageStore } from "../store/useStorageStore";

describe("StorageX utilities", () => {
  it("formats bytes accurately", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1048576)).toBe("1 MB");
    expect(formatBytes(1073741824)).toBe("1 GB");
  });

  it("formats numbers and durations", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatDuration(500)).toBe("500 ms");
    expect(formatDuration(65000)).toBe("1m 5s");
  });
});

describe("StorageX store selection", () => {
  it("toggles, selects, and clears files cleanly", () => {
    const store = useStorageStore.getState();
    store.clearSelection();

    store.toggleFileSelection("D:\\temp\\a.tmp", 2048);
    expect(useStorageStore.getState().selectedForDeletion["D:\\temp\\a.tmp"]).toBe(2048);

    store.toggleFileSelection("D:\\temp\\a.tmp", 2048);
    expect(useStorageStore.getState().selectedForDeletion["D:\\temp\\a.tmp"]).toBeUndefined();

    store.selectMultipleFiles([
      { path: "D:\\temp\\b.tmp", sizeBytes: 100 },
      { path: "D:\\temp\\c.tmp", sizeBytes: 200 },
    ]);
    expect(Object.keys(useStorageStore.getState().selectedForDeletion)).toHaveLength(2);

    store.clearSelection();
    expect(Object.keys(useStorageStore.getState().selectedForDeletion)).toHaveLength(0);
  });

  it("stages and cancels scan permission requests cleanly", () => {
    const store = useStorageStore.getState();
    store.requestQuickScanPermission(["C:\\", "D:\\"]);
    expect(useStorageStore.getState().pendingScanRequest).toEqual({
      mode: "quick",
      targets: ["C:\\", "D:\\"],
    });

    store.cancelScanPermission();
    expect(useStorageStore.getState().pendingScanRequest).toBeNull();
  });

  it("returns to a fresh idle state (currentResult: null) on app reload", async () => {
    vi.spyOn(api, "getBootstrap").mockResolvedValue({
      settings: {
        ...useStorageStore.getState().settings,
        onboardingCompleted: true,
      },
      drives: [],
      defaultLocations: ["C:\\"],
      user: null,
    });
    vi.spyOn(api, "getScanHistory").mockResolvedValue([]);
    vi.spyOn(api, "getCleanupHistory").mockResolvedValue([]);

    const store = useStorageStore.getState();
    useStorageStore.setState({
      currentResult: {
        summary: {
          scanId: "old-scan",
          mode: "quick",
          startedAt: 1,
          finishedAt: 2,
          durationMs: 100,
          targets: ["C:\\"],
          filesScanned: 10,
          foldersScanned: 2,
          totalBytesAnalyzed: 1024,
          duplicateGroupsCount: 0,
          duplicateFilesCount: 0,
          duplicateRecoverableBytes: 0,
          largeFilesCount: 0,
          oldFilesCount: 0,
          tempFilesCount: 0,
          tempBytes: 0,
          potentiallyRecoverableBytes: 0,
          permissionErrorsCount: 0,
          skippedFilesCount: 0,
          status: "completed",
        },
        categories: [],
        largestFolders: [],
        duplicateGroups: [],
        largeFiles: [],
        oldFiles: [],
        tempCandidates: [],
        errors: [],
      },
    });

    await store.initializeApp();
    expect(useStorageStore.getState().currentResult).toBeNull();
  });

  it("redirects to Storage Analyzer with parent folder and highlighted file", () => {
    const store = useStorageStore.getState();
    store.navigateToFileLocation("D:\\Models\\blobs\\model.bin");
    const st = useStorageStore.getState();
    expect(st.activePage).toBe("storage-analyzer");
    expect(st.targetLocationPath).toBe("D:\\Models\\blobs");
    expect(st.highlightedFilePath).toBe("D:\\Models\\blobs\\model.bin");
  });

  it("opens auth modal in signin/signup mode and signs out cleanly", () => {
    const store = useStorageStore.getState();
    store.openAuthModal("signup");
    expect(useStorageStore.getState().authModalOpen).toBe(true);
    expect(useStorageStore.getState().authMode).toBe("signup");

    store.closeAuthModal();
    expect(useStorageStore.getState().authModalOpen).toBe(false);

    store.signOut();
    expect(useStorageStore.getState().user).toBeNull();
    expect(useStorageStore.getState().authModalOpen).toBe(true);
  });

  it("loads snapshot onto dedicated snapshot route cleanly", async () => {
    vi.spyOn(api, "getScanResultById").mockResolvedValue({
      summary: {
        scanId: "snap-1",
        mode: "quick",
        startedAt: 1,
        finishedAt: 2,
        durationMs: 120,
        targets: ["C:\\"],
        filesScanned: 42,
        foldersScanned: 5,
        totalBytesAnalyzed: 4096,
        duplicateGroupsCount: 1,
        duplicateFilesCount: 1,
        duplicateRecoverableBytes: 1024,
        largeFilesCount: 0,
        oldFilesCount: 0,
        tempFilesCount: 0,
        tempBytes: 0,
        potentiallyRecoverableBytes: 1024,
        permissionErrorsCount: 0,
        skippedFilesCount: 0,
        status: "completed",
      },
      categories: [],
      largestFolders: [],
      duplicateGroups: [],
      largeFiles: [],
      oldFiles: [],
      tempCandidates: [],
      errors: [],
    });

    const store = useStorageStore.getState();
    await store.loadScanById("snap-1");
    const st = useStorageStore.getState();
    expect(st.activePage).toBe("snapshot");
    expect(st.snapshotResult?.summary.scanId).toBe("snap-1");
  });
});

