import { useEffect, useState } from "react";
import {
  CheckCircle2,
  FolderPlus,
  HardDrive,
  Lock,
  RefreshCw,
  Shield,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";
import type { PermissionCheckResult } from "@/types/storage";

export function OnboardingModal() {
  const {
    onboardingOpen,
    setOnboardingOpen,
    drives,
    defaultLocations,
    settings,
    saveSettings,
    refreshDrives,
    isElevated,
  } = useStorageStore();

  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [permChecks, setPermChecks] = useState<PermissionCheckResult[]>([]);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (onboardingOpen) {
      const accessibleDrives = drives
        .filter((d) => d.accessible)
        .map((d) => d.mountPoint);
      const initial =
        settings.defaultScanLocations.length > 0
          ? settings.defaultScanLocations
          : accessibleDrives.length > 0
            ? accessibleDrives
            : defaultLocations;
      setSelectedFolders(initial);
      void runPermissionCheck(initial);
    }
  }, [onboardingOpen, drives, defaultLocations]);

  const runPermissionCheck = async (paths: string[]) => {
    if (paths.length === 0) return;
    setChecking(true);
    try {
      const results = await api.checkPermissions(paths);
      setPermChecks(results);
    } catch {
      // ignore
    } finally {
      setChecking(false);
    }
  };

  const handleAddFolder = async () => {
    const picked = await api.pickFolder();
    if (picked && !selectedFolders.includes(picked)) {
      const next = [...selectedFolders, picked];
      setSelectedFolders(next);
      await runPermissionCheck(next);
    }
  };

  const handleToggleDrive = async (mountPoint: string) => {
    const next = selectedFolders.includes(mountPoint)
      ? selectedFolders.filter((p) => p !== mountPoint)
      : [...selectedFolders, mountPoint];
    setSelectedFolders(next);
    await runPermissionCheck(next);
  };

  const handleComplete = async () => {
    await saveSettings({
      ...settings,
      defaultScanLocations: selectedFolders,
      onboardingCompleted: true,
    });
    setOnboardingOpen(false);
  };

  return (
    <Modal
      open={onboardingOpen}
      onOpenChange={(open) => {
        if (!open) {
          void handleComplete();
        }
      }}
      title="Welcome to StorageX"
      description="Local-first Windows storage analysis with strict permission transparency."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="rounded-md border border-border bg-bg-secondary p-4 text-xs text-text-secondary space-y-2">
          <div className="flex items-center gap-2 text-text-primary font-medium">
            <Shield className="h-4 w-4" />
            <span>Why StorageX requests folder & drive access</span>
          </div>
          <p>
            StorageX inspects file metadata, sizes, timestamps, and cryptographic
            content hashes locally on your PC to detect duplicates and reclaimable
            storage. No file names, paths, or contents ever leave your device.
          </p>
          <p>
            Protected Windows system directories remain safeguarded by default, and
            all deletions route to the Windows Recycle Bin unless you explicitly
            choose permanent deletion.
          </p>
        </div>

        {/* Detected Drives */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Local Drives
            </h4>
            <Button size="sm" variant="ghost" onClick={refreshDrives}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {drives.map((drive) => {
              const selected = selectedFolders.includes(drive.mountPoint);
              return (
                <button
                  key={drive.mountPoint}
                  type="button"
                  onClick={() => void handleToggleDrive(drive.mountPoint)}
                  className={`flex items-center justify-between rounded-md border p-3 text-left transition-colors ${
                    selected
                      ? "border-text-primary bg-bg-hover"
                      : "border-border bg-bg-secondary hover:bg-bg-hover"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <HardDrive className="h-4 w-4 shrink-0 text-text-secondary" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-text-primary truncate">
                        {drive.mountPoint} {drive.name ? `(${drive.name})` : ""}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatBytes(drive.usedBytes)} / {formatBytes(drive.totalBytes)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-text-secondary">
                    {drive.accessible ? (selected ? "Selected" : "Include") : "Restricted"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected scan locations & permission checks */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Default Scan Folders & Access Check
            </h4>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => void handleAddFolder()}>
                <FolderPlus className="h-3.5 w-3.5" />
                Add Folder
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void runPermissionCheck(selectedFolders)}
                disabled={checking}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
                Retry Check
              </Button>
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto rounded-md border border-border bg-bg-secondary divide-y divide-border-divider">
            {permChecks.length === 0 ? (
              <div className="p-3 text-xs text-text-muted">
                Select at least one folder or drive to verify read permissions.
              </div>
            ) : (
              permChecks.map((item) => (
                <div
                  key={item.path}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.readable ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-text-primary" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                    )}
                    <span className="truncate font-mono text-[11px] text-text-primary">
                      {item.path}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-text-secondary">
                    {item.readable
                      ? item.writable
                        ? "Read / Clean"
                        : "Read-only"
                      : item.error || "Access denied"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-divider">
          <div className="flex items-center gap-2 text-xs text-text-muted">
            {!isElevated ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void api.requestElevation()}
              >
                <Shield className="h-3.5 w-3.5" />
                Request Administrator Access (Optional)
              </Button>
            ) : (
              <span>Running with Administrator privileges</span>
            )}
          </div>

          <Button variant="primary" onClick={() => void handleComplete()}>
            Save & Continue
          </Button>
        </div>
      </div>
    </Modal>
  );
}
