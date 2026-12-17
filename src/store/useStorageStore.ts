import { create } from "zustand";
import { api } from "@/lib/tauri";
import type {
  AppSettings,
  CleanupHistoryRecord,
  CustomScanConfig,
  DeletionRequest,
  DeletionResult,
  DriveInfo,
  NavPage,
  QuickScanConfig,
  ScanProgressEvent,
  ScanResultPayload,
  ScanSummary,
  SignInPayload,
  SignUpPayload,
  TempCandidate,
  ThemeMode,
  UpdateProfilePayload,
  UserProfile,
} from "@/types/storage";

interface PendingDeletionModal {
  open: boolean;
  paths: string[];
  totalBytes: number;
  source: string;
  permanent: boolean;
}

interface PendingScanRequest {
  mode: "quick" | "deep" | "custom";
  targets?: string[];
  customConfig?: CustomScanConfig;
}

interface StorageState {
  activePage: NavPage;
  sidebarCollapsed: boolean;
  aboutOpen: boolean;
  onboardingOpen: boolean;
  pendingScanRequest: PendingScanRequest | null;

  user: UserProfile | null;
  authInitialized: boolean;
  authModalOpen: boolean;
  authMode: "signin" | "signup";
  authLoading: boolean;
  authError: string | null;

  openAuthModal: (mode?: "signin" | "signup") => void;
  closeAuthModal: () => void;
  clearAuthError: () => void;
  signIn: (payload: SignInPayload) => Promise<void>;
  signUp: (payload: SignUpPayload) => Promise<void>;
  updateUserProfile: (payload: UpdateProfilePayload) => Promise<void>;
  signOut: () => void;

  drives: DriveInfo[];
  drivesLoading: boolean;
  defaultLocations: string[];
  isElevated: boolean;

  settings: AppSettings;
  settingsLoaded: boolean;

  activeScanId: string | null;
  scanProgress: ScanProgressEvent | null;
  scanError: string | null;
  currentResult: ScanResultPayload | null;
  snapshotResult: ScanResultPayload | null;
  scanHistory: ScanSummary[];
  cleanupHistory: CleanupHistoryRecord[];
  tempCandidates: TempCandidate[];
  recycleBinStats: { itemCount: number; totalBytes: number };

  selectedForDeletion: Record<string, number>; // path -> sizeBytes
  deletionModal: PendingDeletionModal;
  lastDeletionResult: DeletionResult | null;
  deleting: boolean;
  targetLocationPath: string | null;
  highlightedFilePath: string | null;
  folderNotice: string | null;

  setActivePage: (page: NavPage) => void;
  navigateToFileLocation: (filePath: string) => void;
  openFolderOnLaptop: (filePath: string) => Promise<void>;
  clearTargetLocation: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  setOnboardingOpen: (open: boolean) => void;

  initializeApp: () => Promise<void>;
  refreshDrives: () => Promise<void>;
  refreshRecycleBin: () => Promise<void>;
  refreshTempCandidates: () => Promise<void>;
  refreshHistory: () => Promise<void>;

  updateTheme: (theme: ThemeMode) => Promise<void>;
  saveSettings: (settings: AppSettings) => Promise<void>;

  runQuickScan: (targets?: string[]) => Promise<void>;
  runDeepScan: (config: CustomScanConfig) => Promise<void>;
  runCustomScan: (config: CustomScanConfig) => Promise<void>;
  requestQuickScanPermission: (targets?: string[]) => void;
  requestDeepScanPermission: (config: CustomScanConfig) => void;
  requestCustomScanPermission: (config: CustomScanConfig) => void;
  confirmScanPermission: (allowedTargets: string[]) => Promise<void>;
  cancelScanPermission: () => void;
  pauseActiveScan: () => Promise<void>;
  resumeActiveScan: () => Promise<void>;
  cancelActiveScan: () => Promise<void>;
  loadScanById: (scanId: string) => Promise<void>;
  removeScanHistory: (scanId: string) => Promise<void>;

  toggleFileSelection: (path: string, sizeBytes: number) => void;
  selectMultipleFiles: (items: Array<{ path: string; sizeBytes: number }>) => void;
  deselectMultipleFiles: (paths: string[]) => void;
  clearSelection: () => void;

  openDeletionModal: (
    paths: string[],
    totalBytes: number,
    source: string,
    permanent?: boolean
  ) => void;
  closeDeletionModal: () => void;
  confirmDeletion: (request: DeletionRequest) => Promise<DeletionResult>;
  clearLastDeletionResult: () => void;
  emptyRecycleBinNow: () => Promise<DeletionResult>;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  defaultScanLocations: [],
  excludedFolders: [
    "C:\\$Recycle.Bin",
    "C:\\System Volume Information",
    "D:\\$Recycle.Bin",
    "D:\\System Volume Information",
  ],
  maxConcurrency: 8,
  minDuplicateSizeBytes: 1024,
  hashPartialThresholdBytes: 65536,
  largeFileThresholdBytes: 100 * 1024 * 1024,
  oldFileDaysThreshold: 90,
  confirmBeforeRecycle: true,
  doubleConfirmPermanent: true,
  onboardingCompleted: false,
};

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  try {
    localStorage.setItem("velodrive-theme", theme);
  } catch {
    // ignore storage restriction
  }
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
  } else if (theme === "light") {
    root.classList.remove("dark");
  } else {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (prefersDark) root.classList.add("dark");
    else root.classList.remove("dark");
  }
}

let initInFlight: Promise<void> | null = null;

export const useStorageStore = create<StorageState>((set, get) => ({
  activePage: "quick-scan",
  sidebarCollapsed: false,
  aboutOpen: false,
  onboardingOpen: false,
  pendingScanRequest: null,

  user: null,
  authInitialized: false,
  authModalOpen: false,
  authMode: "signin",
  authLoading: false,
  authError: null,

  openAuthModal: (mode = "signin") =>
    set({ authModalOpen: true, authMode: mode, authError: null }),
  closeAuthModal: () => set({ authModalOpen: false, authError: null }),
  clearAuthError: () => set({ authError: null }),

  signIn: async (payload) => {
    set({ authLoading: true, authError: null });
    try {
      const res = await api.signIn(payload);
      set({
        user: res.user,
        authInitialized: true,
        authLoading: false,
        authModalOpen: false,
        authError: null,
        scanHistory: [],
        cleanupHistory: [],
        snapshotResult: null,
        currentResult: null,
      });
      void get().refreshHistory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign in failed";
      set({ authLoading: false, authError: msg });
      throw err;
    }
  },

  signUp: async (payload) => {
    set({ authLoading: true, authError: null });
    try {
      const res = await api.signUp(payload);
      set({
        user: res.user,
        authInitialized: true,
        authLoading: false,
        authModalOpen: false,
        authError: null,
        scanHistory: [],
        cleanupHistory: [],
        snapshotResult: null,
        currentResult: null,
      });
      void get().refreshHistory();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Account creation failed";
      set({ authLoading: false, authError: msg });
      throw err;
    }
  },

  updateUserProfile: async (payload) => {
    set({ authLoading: true, authError: null });
    try {
      const res = await api.updateProfile(payload);
      set({ user: res.user, authLoading: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update profile";
      set({ authLoading: false, authError: msg });
      throw err;
    }
  },

  signOut: () => {
    api.signOut();
    set((state) => ({
      user: null,
      activePage: state.activePage === "profile" ? "quick-scan" : state.activePage,
      authModalOpen: true,
      authMode: "signin",
      authError: null,
      scanHistory: [],
      cleanupHistory: [],
      snapshotResult: null,
      currentResult: null,
    }));
  },

  drives: [],
  drivesLoading: false,
  defaultLocations: [],
  isElevated: false,

  settings: DEFAULT_SETTINGS,
  settingsLoaded: false,

  activeScanId: null,
  scanProgress: null,
  scanError: null,
  currentResult: null,
  snapshotResult: null,
  scanHistory: [],
  cleanupHistory: [],
  tempCandidates: [],
  recycleBinStats: { itemCount: 0, totalBytes: 0 },

  selectedForDeletion: {},
  deletionModal: {
    open: false,
    paths: [],
    totalBytes: 0,
    source: "cleanup",
    permanent: false,
  },
  lastDeletionResult: null,
  deleting: false,
  targetLocationPath: null,
  highlightedFilePath: null,
  folderNotice: null,

  setActivePage: (page) => {
    set({ activePage: page });
    if (typeof window !== "undefined") {
      const scanId = get().snapshotResult?.summary.scanId;
      const nextUrl =
        page === "snapshot"
          ? scanId
            ? `/snapshot?scanId=${encodeURIComponent(scanId)}`
            : "/snapshot"
          : "/";
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.pushState({ page, scanId }, "", nextUrl);
      }
    }
  },
  openFolderOnLaptop: async (filePath) => {
    try {
      await api.revealInExplorer(filePath);
    } catch (err) {
      set({
        folderNotice:
          err instanceof Error
            ? `Unable to open folder: ${err.message}`
            : "Unable to open folder location",
      });
      setTimeout(() => set({ folderNotice: null }), 4000);
    }
  },
  navigateToFileLocation: (filePath) => {
    const cleaned = filePath.replace(/[/\\]+$/, "");
    const lastSep = Math.max(cleaned.lastIndexOf("\\"), cleaned.lastIndexOf("/"));
    let parentDir = lastSep > 0 ? cleaned.slice(0, lastSep) : cleaned;
    if (parentDir.length === 2 && parentDir[1] === ":") {
      parentDir = `${parentDir}\\`;
    }
    set({
      activePage: "storage-analyzer",
      targetLocationPath: parentDir,
      highlightedFilePath: filePath,
    });
    void get().openFolderOnLaptop(filePath);
  },
  clearTargetLocation: () =>
    set({ targetLocationPath: null, highlightedFilePath: null }),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setAboutOpen: (open) => set({ aboutOpen: open }),
  setOnboardingOpen: (open) => set({ onboardingOpen: open }),

  initializeApp: async () => {
    if (initInFlight) return initInFlight;
    initInFlight = (async () => {
      try {
        // Single fast bootstrap request (< 15ms) with brief cold-start retry so drives never stay empty
        let boot;
        try {
          boot = await api.getBootstrap();
        } catch {
          await new Promise((r) => setTimeout(r, 700));
          boot = await api.getBootstrap();
        }
        const { settings, drives, defaultLocations, user } = boot;

        if (!user) {
          api.signOut();
        }

        const mergedExclusions = Array.from(
          new Set([
            ...settings.excludedFolders,
            "D:\\$Recycle.Bin",
            "D:\\System Volume Information",
          ])
        );
        const normalizedSettings = { ...settings, excludedFolders: mergedExclusions };
        const driveMounts = drives.filter((d) => d.accessible).map((d) => d.mountPoint);
        const mergedDefaultLocations =
          defaultLocations.length > 0 ? defaultLocations : driveMounts;

        applyThemeToDom(normalizedSettings.theme);

        set({
          settings: normalizedSettings,
          settingsLoaded: true,
          user: user ?? null,
          authInitialized: true,
          onboardingOpen: Boolean(user) && !normalizedSettings.onboardingCompleted,
          drives,
          defaultLocations: mergedDefaultLocations,
          isElevated: false,
          activeScanId: null,
          scanProgress: null,
          scanError: null,
          currentResult: null,
          selectedForDeletion: {},
          lastDeletionResult: null,
        });

        // Non-blocking background hydration for secondary History / Cleanup tabs
        setTimeout(() => {
          void Promise.all([
            api.getScanHistory().catch(() => null),
            api.getCleanupHistory().catch(() => null),
          ]).then(([scanHistory, cleanupHistory]) => {
            set((state) => ({
              scanHistory: scanHistory ?? state.scanHistory,
              cleanupHistory: cleanupHistory ?? state.cleanupHistory,
            }));
          });
        }, 120);
      } catch (err) {
        console.error("Failed to initialize VeloDrive:", err);
        applyThemeToDom("dark");
        set({ settingsLoaded: true, currentResult: null });
      } finally {
        initInFlight = null;
      }
    })();
    return initInFlight;
  },

  refreshDrives: async () => {
    set({ drivesLoading: true });
    try {
      const drives = await api.getDrives(true);
      set({ drives, drivesLoading: false });
    } catch {
      set({ drivesLoading: false });
    }
  },

  refreshRecycleBin: async () => {
    try {
      const recycleBinStats = await api.getRecycleBinStats();
      set({ recycleBinStats });
    } catch {
      // ignore
    }
  },

  refreshTempCandidates: async () => {
    try {
      const tempCandidates = await api.getTempCandidates();
      set({ tempCandidates });
    } catch {
      // ignore
    }
  },

  refreshHistory: async () => {
    try {
      const [scanHistory, cleanupHistory] = await Promise.all([
        api.getScanHistory(),
        api.getCleanupHistory(),
      ]);
      set({ scanHistory, cleanupHistory });
    } catch {
      // ignore
    }
  },

  updateTheme: async (theme) => {
    applyThemeToDom(theme);
    const updated = { ...get().settings, theme };
    set({ settings: updated });
    try {
      await api.saveSettings(updated);
    } catch {
      // ignore
    }
  },

  saveSettings: async (settings) => {
    applyThemeToDom(settings.theme);
    const saved = await api.saveSettings(settings);
    set({ settings: saved });
  },

  runQuickScan: async (targets) => {
    const { settings, defaultLocations, drives } = get();
    const accessibleDrives = drives
      .filter((d) => d.accessible)
      .map((d) => d.mountPoint);
    const resolvedTargets =
      targets && targets.length > 0
        ? targets
        : settings.defaultScanLocations.length > 0
          ? settings.defaultScanLocations
          : accessibleDrives.length > 0
            ? accessibleDrives
            : defaultLocations;

    const config: QuickScanConfig = {
      targets: resolvedTargets,
      exclusions: settings.excludedFolders,
      maxConcurrency: settings.maxConcurrency,
      largeFileThresholdBytes: settings.largeFileThresholdBytes,
      minDuplicateSizeBytes: settings.minDuplicateSizeBytes,
    };

    set({ scanError: null });
    const scanId = await api.startQuickScan(config);
    set({
      activeScanId: scanId,
      scanProgress: {
        scanId,
        status: "running",
        phase: "Initializing quick scan",
        progressPercent: 1,
        filesScanned: 0,
        foldersScanned: 0,
        bytesAnalyzed: 0,
        currentFolder: resolvedTargets[0] ?? "",
        currentFile: "",
        speedFilesPerSec: 0,
        etaSeconds: null,
        permissionErrors: 0,
        skippedFiles: 0,
      },
    });
  },

  runDeepScan: async (config) => {
    set({ scanError: null });
    const scanId = await api.startDeepScan(config);
    set({
      activeScanId: scanId,
      scanProgress: {
        scanId,
        status: "running",
        phase: "Initializing deep scan",
        progressPercent: 1,
        filesScanned: 0,
        foldersScanned: 0,
        bytesAnalyzed: 0,
        currentFolder: config.targets[0] ?? "",
        currentFile: "",
        speedFilesPerSec: 0,
        etaSeconds: null,
        permissionErrors: 0,
        skippedFiles: 0,
      },
    });
  },

  runCustomScan: async (config) => {
    set({ scanError: null });
    const scanId = await api.startCustomScan(config);
    set({
      activeScanId: scanId,
      scanProgress: {
        scanId,
        status: "running",
        phase: "Initializing custom scan",
        progressPercent: 1,
        filesScanned: 0,
        foldersScanned: 0,
        bytesAnalyzed: 0,
        currentFolder: config.targets[0] ?? "",
        currentFile: "",
        speedFilesPerSec: 0,
        etaSeconds: null,
        permissionErrors: 0,
        skippedFiles: 0,
      },
    });
  },

  pauseActiveScan: async () => {
    const id = get().activeScanId;
    if (id) await api.pauseScan(id);
  },

  resumeActiveScan: async () => {
    const id = get().activeScanId;
    if (id) await api.resumeScan(id);
  },

  cancelActiveScan: async () => {
    const id = get().activeScanId;
    if (id) await api.cancelScan(id);
  },

  requestQuickScanPermission: (targets) => {
    set({ pendingScanRequest: { mode: "quick", targets } });
  },

  requestDeepScanPermission: (config) => {
    set({
      pendingScanRequest: {
        mode: "deep",
        targets: config.targets,
        customConfig: config,
      },
    });
  },

  requestCustomScanPermission: (config) => {
    set({
      pendingScanRequest: {
        mode: "custom",
        targets: config.targets,
        customConfig: config,
      },
    });
  },

  confirmScanPermission: async (allowedTargets) => {
    const req = get().pendingScanRequest;
    set({ pendingScanRequest: null });
    if (!req || allowedTargets.length === 0) return;

    if (req.mode === "quick") {
      await get().runQuickScan(allowedTargets);
    } else if (req.mode === "deep" && req.customConfig) {
      await get().runDeepScan({ ...req.customConfig, targets: allowedTargets });
    } else if (req.mode === "custom" && req.customConfig) {
      await get().runCustomScan({ ...req.customConfig, targets: allowedTargets });
    }
  },

  cancelScanPermission: () => {
    set({ pendingScanRequest: null });
  },

  loadScanById: async (scanId) => {
    const res = await api.getScanResultById(scanId);
    if (res) {
      set({
        snapshotResult: res,
        currentResult: res,
        selectedForDeletion: {},
        activePage: "snapshot",
      });
      if (typeof window !== "undefined") {
        window.history.pushState(
          { page: "snapshot", scanId },
          "",
          `/snapshot?scanId=${encodeURIComponent(scanId)}`
        );
      }
    }
  },

  removeScanHistory: async (scanId) => {
    await api.deleteScanHistory(scanId);
    const scanHistory = await api.getScanHistory();
    set({ scanHistory });
  },

  toggleFileSelection: (path, sizeBytes) => {
    const next = { ...get().selectedForDeletion };
    if (path in next) {
      delete next[path];
    } else {
      next[path] = sizeBytes;
    }
    set({ selectedForDeletion: next });
  },

  selectMultipleFiles: (items) => {
    const next = { ...get().selectedForDeletion };
    for (const item of items) {
      next[item.path] = item.sizeBytes;
    }
    set({ selectedForDeletion: next });
  },

  deselectMultipleFiles: (paths) => {
    const next = { ...get().selectedForDeletion };
    for (const p of paths) {
      delete next[p];
    }
    set({ selectedForDeletion: next });
  },

  clearSelection: () => set({ selectedForDeletion: {} }),

  openDeletionModal: (paths, totalBytes, source, permanent = false) =>
    set({
      deletionModal: {
        open: true,
        paths,
        totalBytes,
        source,
        permanent,
      },
    }),

  closeDeletionModal: () =>
    set((s) => ({
      deletionModal: { ...s.deletionModal, open: false },
    })),

  confirmDeletion: async (request) => {
    set({ deleting: true });
    try {
      const result = await api.deleteFiles(request);
      const deletedSet = new Set(
        result.results.filter((r) => r.success).map((r) => r.path)
      );

      // Remove deleted paths from selection and currentResult in memory immediately
      const nextSel = { ...get().selectedForDeletion };
      for (const p of deletedSet) delete nextSel[p];

      const prunePayload = (
        payload: ScanResultPayload | null
      ): ScanResultPayload | null => {
        if (!payload || deletedSet.size === 0) return payload;
        const nextDuplicates = payload.duplicateGroups
          .map((g) => {
            const remaining = g.files.filter((f) => !deletedSet.has(f.path));
            return {
              ...g,
              files: remaining,
              copyCount: remaining.length,
              recoverableBytes:
                remaining.length > 1 ? g.sizeBytes * (remaining.length - 1) : 0,
            };
          })
          .filter((g) => g.files.length > 1);

        const nextLarge = payload.largeFiles.filter((f) => !deletedSet.has(f.path));
        const nextOld = payload.oldFiles.filter((f) => !deletedSet.has(f.path));
        const nextTemp = payload.tempCandidates.filter((t) => !deletedSet.has(t.path));
        const nextDupFilesCount = nextDuplicates.reduce(
          (acc, g) => acc + Math.max(0, g.files.length - 1),
          0
        );
        const nextDupBytes = nextDuplicates.reduce(
          (acc, g) => acc + g.recoverableBytes,
          0
        );
        const nextTempBytes = nextTemp.reduce((acc, t) => acc + t.sizeBytes, 0);

        return {
          ...payload,
          summary: {
            ...payload.summary,
            duplicateGroupsCount: nextDuplicates.length,
            duplicateFilesCount: nextDupFilesCount,
            duplicateRecoverableBytes: nextDupBytes,
            largeFilesCount: nextLarge.length,
            oldFilesCount: nextOld.length,
            tempFilesCount: nextTemp.length,
            tempBytes: nextTempBytes,
            potentiallyRecoverableBytes: nextDupBytes + nextTempBytes,
          },
          duplicateGroups: nextDuplicates,
          largeFiles: nextLarge,
          oldFiles: nextOld,
          tempCandidates: nextTemp,
        };
      };

      const nextResult = prunePayload(get().currentResult);
      const nextSnapshot = prunePayload(get().snapshotResult);

      set({
        deleting: false,
        lastDeletionResult: result,
        selectedForDeletion: nextSel,
        currentResult: nextResult,
        snapshotResult: nextSnapshot,
        deletionModal: { ...get().deletionModal, open: false },
      });

      await Promise.all([
        get().refreshDrives(),
        get().refreshRecycleBin(),
        get().refreshTempCandidates(),
        get().refreshHistory(),
      ]);

      return result;
    } catch (err) {
      set({ deleting: false });
      throw err;
    }
  },

  clearLastDeletionResult: () => set({ lastDeletionResult: null }),

  emptyRecycleBinNow: async () => {
    set({ deleting: true });
    try {
      const result = await api.emptyRecycleBin();
      set({ deleting: false, lastDeletionResult: result });
      await Promise.all([
        get().refreshDrives(),
        get().refreshRecycleBin(),
        get().refreshHistory(),
      ]);
      return result;
    } catch (err) {
      set({ deleting: false });
      throw err;
    }
  },
}));
