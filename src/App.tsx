import { lazy, Suspense, useEffect, useRef } from "react";
import "@/theme/velodrive.css";
import { User } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sidebar } from "@/components/layout/Sidebar";
import { FolderPickerModal } from "@/components/modals/FolderPickerModal";
import { DeletionResultBanner } from "@/components/modals/DeletionResultBanner";
import { AuthOverlay } from "@/components/auth/AuthOverlay";
import { QuickScanPage } from "@/pages/QuickScanPage";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { cancelledScanIds } from "@/lib/scanActions";

// Lazy-load secondary pages & conditional modals so initial load/reload only fetches QuickScan + core shell
const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const DeepScanPage = lazy(() =>
  import("@/pages/DeepScanPage").then((m) => ({ default: m.DeepScanPage }))
);
const DuplicateFinderPage = lazy(() =>
  import("@/pages/DuplicateFinderPage").then((m) => ({
    default: m.DuplicateFinderPage,
  }))
);
const LargeFilesPage = lazy(() =>
  import("@/pages/LargeFilesPage").then((m) => ({ default: m.LargeFilesPage }))
);
const OldFilesPage = lazy(() =>
  import("@/pages/OldFilesPage").then((m) => ({ default: m.OldFilesPage }))
);
const StorageAnalyzerPage = lazy(() =>
  import("@/pages/StorageAnalyzerPage").then((m) => ({
    default: m.StorageAnalyzerPage,
  }))
);
const CleanupCenterPage = lazy(() =>
  import("@/pages/CleanupCenterPage").then((m) => ({
    default: m.CleanupCenterPage,
  }))
);
const ScanHistoryPage = lazy(() =>
  import("@/pages/ScanHistoryPage").then((m) => ({ default: m.ScanHistoryPage }))
);
const SettingsPage = lazy(() =>
  import("@/pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);
const ProfilePage = lazy(() =>
  import("@/pages/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const SnapshotPage = lazy(() =>
  import("@/pages/SnapshotPage").then((m) => ({ default: m.SnapshotPage }))
);

const OnboardingModal = lazy(() =>
  import("@/components/modals/OnboardingModal").then((m) => ({
    default: m.OnboardingModal,
  }))
);
const ScanPermissionModal = lazy(() =>
  import("@/components/modals/ScanPermissionModal").then((m) => ({
    default: m.ScanPermissionModal,
  }))
);
const DeletionModal = lazy(() =>
  import("@/components/modals/DeletionModal").then((m) => ({
    default: m.DeletionModal,
  }))
);
const AboutModal = lazy(() =>
  import("@/components/modals/AboutModal").then((m) => ({ default: m.AboutModal }))
);

const PAGE_TITLES: Record<string, string> = {
  dashboard: "Dashboard",
  "quick-scan": "Quick Scan",
  "deep-scan": "Deep & Custom Scan",
  duplicates: "Duplicate Finder",
  "large-files": "Large Files",
  "old-files": "Old & Potentially Unused Files",
  "storage-analyzer": "Storage Analyzer",
  "cleanup-center": "Cleanup Center",
  "scan-history": "Scan History",
  snapshot: "Scan Snapshot",
  profile: "Profile",
  settings: "Settings",
};

export function App() {
  const {
    activePage,
    setActivePage,
    initializeApp,
    loadScanById,
    refreshDrives,
    refreshHistory,
    refreshTempCandidates,
    scanError,
    folderNotice,
    activeScanId,
    onboardingOpen,
    pendingScanRequest,
    deletionModal,
    aboutOpen,
    user,
    openAuthModal,
  } = useStorageStore();

  const lastProgressAtRef = useRef<number>(0);

  const applyCompletedScan = (result: import("@/types/storage").ScanResultPayload) => {
    const st = useStorageStore.getState();
    if (st.activeScanId && st.activeScanId !== result.summary.scanId) {
      return;
    }
    if (
      result.summary.status === "cancelled" ||
      cancelledScanIds.has(result.summary.scanId)
    ) {
      useStorageStore.setState({
        activeScanId: null,
        scanProgress: null,
      });
      return;
    }
    useStorageStore.setState({
      activeScanId: null,
      scanProgress: null,
      currentResult: result,
      snapshotResult: result,
      selectedForDeletion: {},
      activePage: "snapshot",
    });
    if (typeof window !== "undefined") {
      window.history.pushState(
        { page: "snapshot", scanId: result.summary.scanId },
        "",
        `/snapshot?scanId=${encodeURIComponent(result.summary.scanId)}`
      );
    }
    void refreshDrives();
    void refreshHistory();
    void refreshTempCandidates();
  };

  useEffect(() => {
    void initializeApp().then(() => {
      if (typeof window !== "undefined" && window.location.pathname === "/snapshot") {
        const params = new URLSearchParams(window.location.search);
        const sid = params.get("scanId");
        if (sid) {
          void loadScanById(sid);
        } else {
          useStorageStore.setState({ activePage: "snapshot" });
        }
      }
    });

    const onPopState = () => {
      if (window.location.pathname === "/snapshot") {
        const params = new URLSearchParams(window.location.search);
        const sid = params.get("scanId");
        if (sid) {
          void loadScanById(sid);
        } else {
          useStorageStore.setState({ activePage: "snapshot" });
        }
      } else {
        useStorageStore.setState({ activePage: "quick-scan" });
      }
    };
    window.addEventListener("popstate", onPopState);

    let disposed = false;
    let unlistenProgress: (() => void) | undefined;
    let unlistenComplete: (() => void) | undefined;
    let unlistenFailed: (() => void) | undefined;

    void (async () => {
      const u1 = await api.onScanProgress((event) => {
        const st = useStorageStore.getState();
        if (cancelledScanIds.has(event.scanId) || event.status === "cancelled") {
          return;
        }
        if (st.activeScanId && st.activeScanId !== event.scanId) {
          return;
        }
        lastProgressAtRef.current = Date.now();
        useStorageStore.setState({ scanProgress: event });
      });
      if (disposed) {
        u1();
        return;
      }
      unlistenProgress = u1;

      const u2 = await api.onScanComplete((result) => {
        applyCompletedScan(result);
      });
      if (disposed) {
        u2();
        return;
      }
      unlistenComplete = u2;

      const u3 = await api.onScanFailed((payload) => {
        useStorageStore.setState({
          activeScanId: null,
          scanProgress: null,
          scanError: payload.error,
        });
      });
      if (disposed) {
        u3();
        return;
      }
      unlistenFailed = u3;
    })();

    return () => {
      disposed = true;
      window.removeEventListener("popstate", onPopState);
      unlistenProgress?.();
      unlistenComplete?.();
      unlistenFailed?.();
    };
  }, []);

  // Poll /scans/:scanId/status as a resilient fallback if SSE drops or stalls at 1%
  useEffect(() => {
    if (!activeScanId) return;
    lastProgressAtRef.current = 0;

    let cancelled = false;
    const poll = async () => {
      if (cancelled || Date.now() - lastProgressAtRef.current < 1400) return;
      try {
        const st = await api.getScanStatus(activeScanId);
        if (cancelled || useStorageStore.getState().activeScanId !== activeScanId) {
          return;
        }
        if (st.state === "running" && st.progress) {
          lastProgressAtRef.current = Date.now();
          useStorageStore.setState({ scanProgress: st.progress });
        } else if (st.state === "completed" && st.result) {
          applyCompletedScan(st.result);
        } else if (st.state === "failed") {
          useStorageStore.setState({
            activeScanId: null,
            scanProgress: null,
            scanError: st.error || "Scan failed",
          });
        } else if (st.state === "missing") {
          useStorageStore.setState({
            activeScanId: null,
            scanProgress: null,
            scanError: "Scan connection was interrupted. Please start the scan again.",
          });
        }
      } catch {
        // Retry on next interval if API is mid-restart
      }
    };

    const initial = setTimeout(() => void poll(), 750);
    const interval = setInterval(() => void poll(), 1200);
    return () => {
      cancelled = true;
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [activeScanId]);

  const renderPage = () => {
    switch (activePage) {
      case "dashboard":
        return <DashboardPage />;
      case "quick-scan":
        return <QuickScanPage />;
      case "deep-scan":
        return <DeepScanPage />;
      case "duplicates":
        return <DuplicateFinderPage />;
      case "large-files":
        return <LargeFilesPage />;
      case "old-files":
        return <OldFilesPage />;
      case "storage-analyzer":
        return <StorageAnalyzerPage />;
      case "cleanup-center":
        return <CleanupCenterPage />;
      case "scan-history":
        return <ScanHistoryPage />;
      case "snapshot":
        return <SnapshotPage />;
      case "profile":
        return <ProfilePage />;
      case "settings":
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <TooltipProvider>
      <div
        data-scanning={activeScanId ? "true" : "false"}
        onClickCapture={(e) => {
          if (!user) {
            e.preventDefault();
            e.stopPropagation();
            openAuthModal("signin");
          }
        }}
        className="relative flex h-screen w-screen overflow-hidden bg-bg-main text-text-primary"
      >
        {/* Lightweight radial ambient background bloom (zero CSS blur filter cost) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-36 left-1/3 h-96 w-96 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(66,133,244,0.09) 0%, transparent 70%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-1/4 h-80 w-80 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(52,168,83,0.08) 0%, transparent 70%)",
          }}
        />

        <Sidebar />

        <div className="relative flex flex-1 flex-col min-w-0 overflow-hidden">
          {/* Clean Top Navigation */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-divider bg-bg-main/95 px-6">
            <div className="flex items-center gap-2 text-xs text-text-secondary">
              <span className="font-semibold tracking-tight text-text-primary">
                VeloDrive
              </span>
              <span className="text-text-muted">/</span>
              <span className="font-medium text-text-primary">
                {PAGE_TITLES[activePage] ?? "Dashboard"}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {user && (
                <button
                  type="button"
                  onClick={() => setActivePage("profile")}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-bg-card px-3 py-1.5 text-[11px] font-medium text-text-primary hover:bg-bg-hover transition-colors"
                >
                  <User className="h-3.5 w-3.5" />
                  <span className="max-w-[120px] truncate">{user.fullName}</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto px-6 py-5">
            <div className="mx-auto max-w-6xl space-y-5">
              {scanError && (
                <div className="rounded-lg border border-border bg-bg-secondary px-4 py-3 text-xs text-text-primary">
                  Scan error: {scanError}
                </div>
              )}
              <DeletionResultBanner />
              <Suspense
                fallback={
                  <div className="space-y-4 py-4">
                    <div className="h-7 w-48 animate-pulse rounded-lg bg-bg-secondary" />
                    <div className="h-56 w-full animate-pulse rounded-2xl border border-border bg-bg-card" />
                  </div>
                }
              >
                <div key={activePage} className="vd-page-enter">
                  {renderPage()}
                </div>
              </Suspense>
            </div>
          </main>
        </div>
      </div>

      <Suspense fallback={null}>
        {onboardingOpen && <OnboardingModal />}
        {pendingScanRequest !== null && <ScanPermissionModal />}
        {deletionModal.open && <DeletionModal />}
        {aboutOpen && <AboutModal />}
      </Suspense>
      <FolderPickerModal />
      <AuthOverlay />
      {folderNotice && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md rounded-2xl border border-[#4285F4]/40 bg-bg-card px-4 py-2.5 text-xs text-text-primary shadow-lg vd-card-glass">
          {folderNotice}
        </div>
      )}
    </TooltipProvider>
  );
}

export default App;
