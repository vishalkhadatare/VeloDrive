import { lazy, Suspense, useEffect } from "react";
import "@/theme/velodrive.css";
import { LogIn, User } from "lucide-react";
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
  profile: "Profile",
  settings: "Settings",
};

export function App() {
  const {
    activePage,
    setActivePage,
    initializeApp,
    refreshDrives,
    refreshHistory,
    refreshTempCandidates,
    scanError,
    activeScanId,
    drives,
    onboardingOpen,
    pendingScanRequest,
    deletionModal,
    aboutOpen,
    user,
    openAuthModal,
  } = useStorageStore();

  useEffect(() => {
    void initializeApp();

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
        useStorageStore.setState({ scanProgress: event });
      });
      if (disposed) {
        u1();
        return;
      }
      unlistenProgress = u1;

      const u2 = await api.onScanComplete((result) => {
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
          selectedForDeletion: {},
        });
        void refreshDrives();
        void refreshHistory();
        void refreshTempCandidates();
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
      unlistenProgress?.();
      unlistenComplete?.();
      unlistenFailed?.();
    };
  }, []);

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
              {/* Upgraded Drive Capacity & Live Status Pill */}
              <div className="aurora-border-pill rounded-full p-[1px]">
                <div className="inline-flex items-center gap-3 rounded-full bg-bg-card px-3.5 py-1.5 text-[11px] font-medium text-text-primary shadow-sm">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full aurora-4color ${
                      activeScanId ? "animate-pulse" : ""
                    }`}
                  />
                  {activeScanId ? (
                    <span>Scanning Drives Live</span>
                  ) : drives.length > 0 ? (
                    <div className="flex items-center gap-3">
                      {drives.slice(0, 3).map((d) => (
                        <div
                          key={d.mountPoint}
                          className="flex items-center gap-1.5"
                          title={`${d.mountPoint} · ${Math.round(d.usagePercent)}% used`}
                        >
                          <span className="font-mono text-[11px] font-semibold text-text-primary">
                            {d.mountPoint.replace("\\", "")}
                          </span>
                          <span className="h-1.5 w-8 overflow-hidden rounded-full bg-bg-secondary border border-border">
                            <span
                              className="block h-full rounded-full aurora-4color"
                              style={{ width: `${Math.min(100, Math.round(d.usagePercent))}%` }}
                            />
                          </span>
                        </div>
                      ))}
                      <span className="text-text-muted hidden sm:inline">· Ready</span>
                    </div>
                  ) : (
                    <span>Local Volumes · Ready</span>
                  )}
                </div>
              </div>

              {user ? (
                <button
                  type="button"
                  onClick={() => setActivePage("profile")}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-bg-card px-3 py-1.5 text-[11px] font-medium text-text-primary hover:bg-bg-hover transition-colors"
                >
                  <User className="h-3.5 w-3.5" />
                  <span className="max-w-[120px] truncate">{user.fullName}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal("signin")}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold vd-exec-btn transition-opacity hover:opacity-90"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In / Sign Up</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto px-6 py-6">
            <div className="mx-auto max-w-6xl space-y-5">
              {!user && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#4285F4]/30 bg-bg-card px-4 py-3 text-xs text-text-primary shadow-sm">
                  <span>
                    Sign in or create an account to use VeloDrive — clicking any option opens Sign In / Sign Up.
                  </span>
                  <button
                    type="button"
                    className="rounded-full px-3 py-1 text-[11px] font-semibold vd-exec-btn"
                  >
                    Sign In / Sign Up
                  </button>
                </div>
              )}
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
    </TooltipProvider>
  );
}

export default App;
