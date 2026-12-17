import { useEffect } from "react";
import "@/theme/velodrive.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sidebar } from "@/components/layout/Sidebar";
import { OnboardingModal } from "@/components/modals/OnboardingModal";
import { ScanPermissionModal } from "@/components/modals/ScanPermissionModal";
import { DeletionModal } from "@/components/modals/DeletionModal";
import { AboutModal } from "@/components/modals/AboutModal";
import { FolderPickerModal } from "@/components/modals/FolderPickerModal";
import { DeletionResultBanner } from "@/components/modals/DeletionResultBanner";
import { DashboardPage } from "@/pages/DashboardPage";
import { QuickScanPage } from "@/pages/QuickScanPage";
import { DeepScanPage } from "@/pages/DeepScanPage";
import { DuplicateFinderPage } from "@/pages/DuplicateFinderPage";
import { LargeFilesPage } from "@/pages/LargeFilesPage";
import { OldFilesPage } from "@/pages/OldFilesPage";
import { StorageAnalyzerPage } from "@/pages/StorageAnalyzerPage";
import { CleanupCenterPage } from "@/pages/CleanupCenterPage";
import { ScanHistoryPage } from "@/pages/ScanHistoryPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { cancelledScanIds } from "@/lib/scanActions";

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
  settings: "Settings",
};

export function App() {
  const {
    activePage,
    initializeApp,
    refreshDrives,
    refreshHistory,
    refreshTempCandidates,
    scanError,
    activeScanId,
    drives,
  } = useStorageStore();

  useEffect(() => {
    void initializeApp();

    let unlistenProgress: (() => void) | undefined;
    let unlistenComplete: (() => void) | undefined;
    let unlistenFailed: (() => void) | undefined;

    void (async () => {
      unlistenProgress = await api.onScanProgress((event) => {
        const st = useStorageStore.getState();
        if (cancelledScanIds.has(event.scanId) || event.status === "cancelled") {
          return;
        }
        if (st.activeScanId && st.activeScanId !== event.scanId) {
          return;
        }
        useStorageStore.setState({ scanProgress: event });
      });

      unlistenComplete = await api.onScanComplete((result) => {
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

      unlistenFailed = await api.onScanFailed((payload) => {
        useStorageStore.setState({
          activeScanId: null,
          scanProgress: null,
          scanError: payload.error,
        });
      });
    })();

    return () => {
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
      case "settings":
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <TooltipProvider>
      <div className="relative flex h-screen w-screen overflow-hidden bg-bg-main text-text-primary">
        {/* Ambient pastel / aurora background bloom */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/3 h-80 w-80 rounded-full bg-[#4285F4]/10 dark:bg-[#4285F4]/12 blur-[100px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-[#34A853]/10 dark:bg-[#9B72CB]/10 blur-[110px]"
        />

        <Sidebar />

        <div className="relative flex flex-1 flex-col min-w-0 overflow-hidden">
          {/* Clean Top Navigation */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-divider bg-bg-main/85 backdrop-blur-[18px] px-6">
            <div className="flex items-center gap-2 text-xs text-text-secondary">
              <span className="font-semibold tracking-tight text-text-primary">
                VeloDrive
              </span>
              <span className="text-text-muted">/</span>
              <span className="font-medium text-text-primary">
                {PAGE_TITLES[activePage] ?? "Dashboard"}
              </span>
            </div>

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
          </header>

          <main className="flex-1 overflow-y-auto px-6 py-6">
            <div className="mx-auto max-w-6xl space-y-5">
              {scanError && (
                <div className="rounded-lg border border-border bg-bg-secondary px-4 py-3 text-xs text-text-primary">
                  Scan error: {scanError}
                </div>
              )}
              <DeletionResultBanner />
              <div key={activePage} className="vd-page-enter">
                {renderPage()}
              </div>
            </div>
          </main>
        </div>
      </div>

      <OnboardingModal />
      <ScanPermissionModal />
      <DeletionModal />
      <AboutModal />
      <FolderPickerModal />
    </TooltipProvider>
  );
}

export default App;
