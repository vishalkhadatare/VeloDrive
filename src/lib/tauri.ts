import { openServerFolderPicker } from "@/components/modals/FolderPickerModal";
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

export type UnlistenFn = () => void;

const API_BASE = "/api";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore non-json error response
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

// Shared SSE EventSource multiplexer for real-time Express -> React scan telemetry
type EventListenersMap = {
  "scan-progress": Set<(payload: ScanProgressEvent) => void>;
  "scan-complete": Set<(payload: ScanResultPayload) => void>;
  "scan-failed": Set<(payload: { scanId: string; error: string }) => void>;
};

const listeners: EventListenersMap = {
  "scan-progress": new Set(),
  "scan-complete": new Set(),
  "scan-failed": new Set(),
};

let sharedEventSource: EventSource | null = null;
let closeEventSourceTimer: ReturnType<typeof setTimeout> | null = null;

function ensureEventSource() {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return;
  }
  if (closeEventSourceTimer) {
    clearTimeout(closeEventSourceTimer);
    closeEventSourceTimer = null;
  }
  if (sharedEventSource) return;

  const es = new EventSource(`${API_BASE}/scans/events`);
  es.addEventListener("scan-progress", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as ScanProgressEvent;
      for (const cb of listeners["scan-progress"]) cb(data);
    } catch {
      // ignore malformed SSE chunk
    }
  });
  es.addEventListener("scan-complete", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as ScanResultPayload;
      for (const cb of listeners["scan-complete"]) cb(data);
    } catch {
      // ignore malformed SSE chunk
    }
  });
  es.addEventListener("scan-failed", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as {
        scanId: string;
        error: string;
      };
      for (const cb of listeners["scan-failed"]) cb(data);
    } catch {
      // ignore malformed SSE chunk
    }
  });

  sharedEventSource = es;
}

function maybeCloseEventSource() {
  const total =
    listeners["scan-progress"].size +
    listeners["scan-complete"].size +
    listeners["scan-failed"].size;
  if (total === 0 && sharedEventSource && !closeEventSourceTimer) {
    closeEventSourceTimer = setTimeout(() => {
      closeEventSourceTimer = null;
      const currentTotal =
        listeners["scan-progress"].size +
        listeners["scan-complete"].size +
        listeners["scan-failed"].size;
      if (currentTotal === 0 && sharedEventSource) {
        sharedEventSource.close();
        sharedEventSource = null;
      }
    }, 150);
  }
}

export const api = {
  getBootstrap: () =>
    requestJson<{
      settings: AppSettings;
      drives: DriveInfo[];
      defaultLocations: string[];
    }>("/bootstrap"),
  getDrives: (fresh = false) =>
    requestJson<DriveInfo[]>(fresh ? "/drives?fresh=1" : "/drives"),
  getDefaultLocations: () => requestJson<string[]>("/default-locations"),
  checkPermissions: (paths: string[]) =>
    requestJson<PermissionCheckResult[]>("/permissions/check", {
      method: "POST",
      body: JSON.stringify({ paths }),
    }),
  isElevated: async () => false,
  requestElevation: async () => false,

  startQuickScan: async (config: QuickScanConfig) => {
    const res = await requestJson<{ scanId: string }>("/scans/quick", {
      method: "POST",
      body: JSON.stringify({ config }),
    });
    return res.scanId;
  },
  startDeepScan: async (config: CustomScanConfig) => {
    const res = await requestJson<{ scanId: string }>("/scans/deep", {
      method: "POST",
      body: JSON.stringify({ config }),
    });
    return res.scanId;
  },
  startCustomScan: async (config: CustomScanConfig) => {
    const res = await requestJson<{ scanId: string }>("/scans/custom", {
      method: "POST",
      body: JSON.stringify({ config }),
    });
    return res.scanId;
  },
  pauseScan: async (scanId: string) => {
    await requestJson(`/scans/${encodeURIComponent(scanId)}/pause`, {
      method: "POST",
    });
  },
  resumeScan: async (scanId: string) => {
    await requestJson(`/scans/${encodeURIComponent(scanId)}/resume`, {
      method: "POST",
    });
  },
  cancelScan: async (scanId: string) => {
    await requestJson(`/scans/${encodeURIComponent(scanId)}/cancel`, {
      method: "POST",
    });
  },

  getLatestScanResult: () =>
    requestJson<ScanResultPayload | null>("/scans/latest"),
  getScanResultById: (scanId: string) =>
    requestJson<ScanResultPayload | null>(`/scans/${encodeURIComponent(scanId)}`),
  getScanHistory: () => requestJson<ScanSummary[]>("/scans"),
  deleteScanHistory: async (scanId: string) => {
    await requestJson(`/scans/${encodeURIComponent(scanId)}`, {
      method: "DELETE",
    });
  },

  getFolderContents: (dirPath: string, scanId?: string) => {
    const params = new URLSearchParams({ path: dirPath });
    if (scanId) params.set("scanId", scanId);
    return requestJson<FolderContents>(`/folders?${params.toString()}`);
  },

  getTempCandidates: () => requestJson<TempCandidate[]>("/temp-candidates"),
  getRecycleBinStats: () =>
    requestJson<{ itemCount: number; totalBytes: number }>("/recycle-bin"),
  emptyRecycleBin: () =>
    requestJson<DeletionResult>("/recycle-bin/empty", { method: "POST" }),

  deleteFiles: (request: DeletionRequest) =>
    requestJson<DeletionResult>("/files/delete", {
      method: "POST",
      body: JSON.stringify({ request }),
    }),
  getCleanupHistory: () => requestJson<CleanupHistoryRecord[]>("/cleanup-history"),

  getSettings: () => requestJson<AppSettings>("/settings"),
  saveSettings: (settings: AppSettings) =>
    requestJson<AppSettings>("/settings", {
      method: "PUT",
      body: JSON.stringify({ settings }),
    }),

  getFilePreview: (filePath: string) =>
    requestJson<{
      kind: "text" | "binary" | "image" | "unavailable";
      content: string;
      sizeBytes: number;
    }>("/files/preview", {
      method: "POST",
      body: JSON.stringify({ path: filePath }),
    }),

  pickFolder: () => openServerFolderPicker(),

  revealInExplorer: async (filePath: string) => {
    await requestJson("/files/reveal", {
      method: "POST",
      body: JSON.stringify({ path: filePath }),
    });
  },

  openFile: async (filePath: string) => {
    await requestJson("/files/open", {
      method: "POST",
      body: JSON.stringify({ path: filePath }),
    });
  },

  onScanProgress: async (
    cb: (event: ScanProgressEvent) => void
  ): Promise<UnlistenFn> => {
    ensureEventSource();
    listeners["scan-progress"].add(cb);
    return () => {
      listeners["scan-progress"].delete(cb);
      maybeCloseEventSource();
    };
  },

  onScanComplete: async (
    cb: (result: ScanResultPayload) => void
  ): Promise<UnlistenFn> => {
    ensureEventSource();
    listeners["scan-complete"].add(cb);
    return () => {
      listeners["scan-complete"].delete(cb);
      maybeCloseEventSource();
    };
  },

  onScanFailed: async (
    cb: (payload: { scanId: string; error: string }) => void
  ): Promise<UnlistenFn> => {
    ensureEventSource();
    listeners["scan-failed"].add(cb);
    return () => {
      listeners["scan-failed"].delete(cb);
      maybeCloseEventSource();
    };
  },
};
