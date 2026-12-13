import { describe, expect, it } from "vitest";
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
});

