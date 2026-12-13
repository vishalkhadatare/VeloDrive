import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";
import type { PermissionCheckResult } from "@/types/storage";

export function ScanPermissionModal() {
  const {
    pendingScanRequest,
    drives,
    defaultLocations,
    isElevated,
    confirmScanPermission,
    cancelScanPermission,
    refreshDrives,
  } = useStorageStore();

  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [checks, setChecks] = useState<Record<string, PermissionCheckResult>>({});
  const [checking, setChecking] = useState(false);

  const driveTargets = useMemo(() => drives.map((d) => d.mountPoint), [drives]);

  const initialRequestedTargets = useMemo(() => {
    if (!pendingScanRequest) return [];
    if (
      pendingScanRequest.customConfig &&
      pendingScanRequest.customConfig.targets.length > 0
    ) {
      return pendingScanRequest.customConfig.targets;
    }
    if (pendingScanRequest.targets && pendingScanRequest.targets.length > 0) {
      return pendingScanRequest.targets;
    }
    const accessibleDrives = drives
      .filter((d) => d.accessible)
      .map((d) => d.mountPoint);
    return accessibleDrives.length > 0 ? accessibleDrives : defaultLocations;
  }, [pendingScanRequest, drives, defaultLocations]);

  const runChecks = async (paths: string[]) => {
    if (paths.length === 0) return;
    setChecking(true);
    try {
      const results = await api.checkPermissions(paths);
      const map: Record<string, PermissionCheckResult> = {};
      for (const r of results) {
        map[r.path] = r;
      }
      setChecks(map);
    } catch {
      // ignore check error; button remains usable for accessible paths
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!pendingScanRequest) return;
    const combined = Array.from(
      new Set([
        ...drives.filter((d) => d.accessible).map((d) => d.mountPoint),
        ...initialRequestedTargets,
      ])
    );
    setSelectedTargets(
      initialRequestedTargets.length > 0 ? initialRequestedTargets : combined
    );
    void runChecks(Array.from(new Set([...driveTargets, ...combined])));
  }, [pendingScanRequest, drives, initialRequestedTargets, driveTargets]);

  if (!pendingScanRequest) {
    return null;
  }

  const toggleTarget = (path: string) => {
    setSelectedTargets((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const customFolders = selectedTargets.filter(
    (t) => !driveTargets.includes(t)
  );
  const allExtraFolders = Array.from(
    new Set([
      ...customFolders,
      ...initialRequestedTargets.filter((t) => !driveTargets.includes(t)),
    ])
  );

  const modeLabel =
    pendingScanRequest.mode === "quick"
      ? "Quick Scan"
      : pendingScanRequest.mode === "deep"
        ? "Deep Scan"
        : "Custom Scan";

  return (
    <Modal
      open={Boolean(pendingScanRequest)}
      onOpenChange={(open) => {
        if (!open) cancelScanPermission();
      }}
      title="Drive & Folder Access Permission"
      description={`StorageX requests your permission to read and analyze local drives (${
        drives.map((d) => d.mountPoint.replace("\\", "")).join(" and ") || "C: and D:"
      }) before starting ${modeLabel}.`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-bg-secondary p-4 text-xs text-text-secondary space-y-1.5">
          <div className="flex items-center gap-2 font-medium text-text-primary">
            <Shield className="h-4 w-4 shrink-0" />
            <span>Read-Only Analysis Authorization</span>
          </div>
          <p>
            StorageX scans file metadata and cryptographic hashes strictly
            locally on your PC. Nothing is modified or deleted during a scan,
            and protected Windows system directories remain safeguarded.
          </p>
        </div>

        {/* Drives permission list (C:\, D:\, etc.) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
              Allow Access to Local Drives
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={checking}
              onClick={() => {
                void refreshDrives();
                void runChecks(
                  Array.from(new Set([...driveTargets, ...selectedTargets]))
                );
              }}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
              />
              Re-check Access
            </Button>
          </div>

          <div className="space-y-2">
            {drives.map((drive) => {
              const checked = selectedTargets.includes(drive.mountPoint);
              const perm = checks[drive.mountPoint];
              const isReadable = perm ? perm.readable : drive.accessible;
              return (
                <label
                  key={drive.mountPoint}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 cursor-pointer transition-colors ${
                    checked
                      ? "border-text-primary bg-bg-hover"
                      : "border-border bg-bg-secondary hover:bg-bg-hover"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Checkbox
                      checked={checked}
                      disabled={!isReadable}
                      onCheckedChange={() => toggleTarget(drive.mountPoint)}
                    />
                    <HardDrive className="h-4 w-4 shrink-0 text-text-secondary" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-text-primary truncate">
                        {drive.mountPoint}{" "}
                        {drive.name ? `(${drive.name})` : "Local Disk"}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatBytes(drive.usedBytes)} used ·{" "}
                        {formatBytes(drive.availableBytes)} free of{" "}
                        {formatBytes(drive.totalBytes)} ({drive.fileSystem || "NTFS"})
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-text-secondary">
                    {isReadable ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-text-primary" />
                        <span>Allowed</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5 text-text-muted" />
                        <span>{perm?.error || "Restricted"}</span>
                      </>
                    )}
                  </div>
                </label>
              );
            })}

            {allExtraFolders.map((folder) => {
              const checked = selectedTargets.includes(folder);
              const perm = checks[folder];
              return (
                <label
                  key={folder}
                  className={`flex items-center justify-between gap-3 rounded-md border p-2.5 cursor-pointer transition-colors ${
                    checked
                      ? "border-text-primary bg-bg-hover"
                      : "border-border bg-bg-secondary hover:bg-bg-hover"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleTarget(folder)}
                    />
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                    <span className="truncate font-mono text-xs text-text-primary">
                      {folder}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-text-secondary">
                    {perm ? (perm.readable ? "Readable" : "Restricted") : "Folder"}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-divider pt-3">
          <div>
            {!isElevated ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void api.requestElevation()}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Run as Administrator (UAC)
              </Button>
            ) : (
              <span className="text-[11px] text-text-muted">
                Administrator privileges active
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={cancelScanPermission}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={selectedTargets.length === 0}
              onClick={() => void confirmScanPermission(selectedTargets)}
            >
              Allow &amp; Start Scan
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
