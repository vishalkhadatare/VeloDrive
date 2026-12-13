import { describe, expect, it } from "vitest";
import {
  cancelledScanIds,
  pauseScanNow,
  resumeScanNow,
  stopScanNow,
} from "../lib/scanActions";
import { useStorageStore } from "../store/useStorageStore";

describe("StorageX scan actions", () => {
  it("handles optimistic pause, resume, and stop immediately", async () => {
    cancelledScanIds.clear();
    useStorageStore.setState({
      activeScanId: "scan-123",
      scanProgress: {
        scanId: "scan-123",
        status: "running",
        phase: "Scanning files",
        progressPercent: 42,
        filesScanned: 500,
        foldersScanned: 40,
        bytesAnalyzed: 1024000,
        currentFolder: "D:\\Test",
        currentFile: "sample.bin",
        speedFilesPerSec: 1200,
        etaSeconds: null,
        permissionErrors: 0,
        skippedFiles: 0,
      },
    });

    await pauseScanNow();
    expect(useStorageStore.getState().scanProgress?.status).toBe("paused");
    expect(useStorageStore.getState().scanProgress?.phase).toBe("Paused");

    await resumeScanNow();
    expect(useStorageStore.getState().scanProgress?.status).toBe("running");

    await stopScanNow();
    expect(useStorageStore.getState().activeScanId).toBeNull();
    expect(useStorageStore.getState().scanProgress).toBeNull();
    expect(cancelledScanIds.has("scan-123")).toBe(true);
  });
});
