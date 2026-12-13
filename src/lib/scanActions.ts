import { api } from "@/lib/tauri";
import { useStorageStore } from "@/store/useStorageStore";

export const cancelledScanIds = new Set<string>();

export async function pauseScanNow(): Promise<void> {
  const { activeScanId, scanProgress } = useStorageStore.getState();
  if (!activeScanId) return;
  if (scanProgress) {
    useStorageStore.setState({
      scanProgress: {
        ...scanProgress,
        status: "paused",
        phase: "Paused",
        speedFilesPerSec: 0,
      },
    });
  }
  try {
    await api.pauseScan(activeScanId);
  } catch {
    // ignore if scan already ended
  }
}

export async function resumeScanNow(): Promise<void> {
  const { activeScanId, scanProgress } = useStorageStore.getState();
  if (!activeScanId) return;
  if (scanProgress) {
    useStorageStore.setState({
      scanProgress: {
        ...scanProgress,
        status: "running",
        phase: "Resuming scan",
      },
    });
  }
  try {
    await api.resumeScan(activeScanId);
  } catch {
    // ignore if scan already ended
  }
}

export async function stopScanNow(): Promise<void> {
  const { activeScanId } = useStorageStore.getState();
  if (!activeScanId) return;
  cancelledScanIds.add(activeScanId);
  useStorageStore.setState({
    activeScanId: null,
    scanProgress: null,
  });
  try {
    await api.cancelScan(activeScanId);
  } catch {
    // ignore if scan already ended
  }
}
