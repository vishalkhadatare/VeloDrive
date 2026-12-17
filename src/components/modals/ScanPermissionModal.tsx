import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Loader2,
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
  const [detecting, setDetecting] = useState(false);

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

  const detectAndVerifyDrives = async () => {
    setDetecting(true);
    try {
      // Query fresh physical/logical drives (works for 1, 2, or 3+ drives dynamically)
      await refreshDrives();
      const latestDrives = useStorageStore.getState().drives;
      const accessibleMounts = latestDrives
        .filter((d) => d.accessible)
        .map((d) => d.mountPoint);

      const customExtra = initialRequestedTargets.filter(
        (t) => !latestDrives.some((d) => d.mountPoint === t)
      );

      const nextSelected =
        pendingScanRequest?.mode === "custom" && initialRequestedTargets.length > 0
          ? initialRequestedTargets
          : Array.from(new Set([...accessibleMounts, ...customExtra]));

      setSelectedTargets(nextSelected);

      const allToCheck = Array.from(
        new Set([...latestDrives.map((d) => d.mountPoint), ...nextSelected])
      );
      if (allToCheck.length > 0) {
        const results = await api.checkPermissions(allToCheck);
        const map: Record<string, PermissionCheckResult> = {};
        for (const r of results) {
          map[r.path] = r;
        }
        setChecks(map);
      }
    } catch {
      // Keep available targets selectable cleanly even if permission probe errors
    } finally {
      setDetecting(false);
    }
  };

  useEffect(() => {
    if (!pendingScanRequest) return;
    void detectAndVerifyDrives();
  }, [pendingScanRequest]);

  if (!pendingScanRequest) {
    return null;
  }

  const toggleTarget = (path: string) => {
    setSelectedTargets((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const customFolders = selectedTargets.filter((t) => !driveTargets.includes(t));
  const allExtraFolders = Array.from(
    new Set([
      ...customFolders,
      ...initialRequestedTargets.filter((t) => !driveTargets.includes(t)),
    ])
  );

  const totalStorageBytes = drives.reduce((acc, d) => acc + d.totalBytes, 0);
  const usedStorageBytes = drives.reduce((acc, d) => acc + d.usedBytes, 0);
  const availableStorageBytes = drives.reduce((acc, d) => acc + d.availableBytes, 0);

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
      title="Detect Drives & Grant Access"
      description={
        detecting
          ? `Detecting all available drives and measuring exact storage before ${modeLabel}...`
          : `Detected ${drives.length} ${drives.length === 1 ? "drive" : "drives"} (${
              drives.map((d) => d.mountPoint.replace("\\", "")).join(", ") || "Local Disk"
            }) totaling ${formatBytes(totalStorageBytes)}. Review storage and allow access to start ${modeLabel}.`
      }
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-bg-secondary p-4 text-xs text-text-secondary space-y-1.5">
          <div className="flex items-center justify-between gap-2 font-medium text-text-primary">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 shrink-0" />
              <span>Detected Storage Overview</span>
            </div>
            <span className="rounded-full border border-border bg-bg-card px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-text-primary">
              {detecting
                ? "Detecting..."
                : `${drives.length} ${drives.length === 1 ? "Drive" : "Drives"} Available`}
            </span>
          </div>
          {detecting ? (
            <div className="flex items-center gap-2 pt-1 text-text-secondary">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Scanning local volumes for exact total, used, and free space...</span>
            </div>
          ) : (
            <p className="tabular-nums">
              Total Capacity:{" "}
              <strong className="text-text-primary">{formatBytes(totalStorageBytes)}</strong>{" "}
              · Used:{" "}
              <strong className="text-text-primary">{formatBytes(usedStorageBytes)}</strong>{" "}
              · Free:{" "}
              <strong className="text-text-primary">{formatBytes(availableStorageBytes)}</strong>
            </p>
          )}
        </div>

        {/* Dynamically Detected Drives List (works for 1, 2, or N drives) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
              Available Drives ({drives.length})
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={detecting}
              onClick={() => void detectAndVerifyDrives()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${detecting ? "animate-spin" : ""}`}
              />
              Re-detect Drives
            </Button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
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
                      disabled={!isReadable || detecting}
                      onCheckedChange={() => toggleTarget(drive.mountPoint)}
                    />
                    <HardDrive className="h-4 w-4 shrink-0 text-text-secondary" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-text-primary truncate">
                        {drive.mountPoint}{" "}
                        {drive.name ? `(${drive.name})` : "(Local Disk)"} ·{" "}
                        <span className="text-text-muted">
                          {Math.round(drive.usagePercent)}% used
                        </span>
                      </p>
                      <p className="text-[11px] tabular-nums text-text-muted">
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

            {!detecting && drives.length === 0 && (
              <div className="rounded-2xl border border-border bg-bg-secondary p-4 text-center text-xs text-text-muted">
                No accessible drives detected. Click Re-detect Drives to retry.
              </div>
            )}

            {allExtraFolders.map((folder) => {
              const checked = selectedTargets.includes(folder);
              const perm = checks[folder];
              return (
                <label
                  key={folder}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3 cursor-pointer transition-colors ${
                    checked
                      ? "border-text-primary bg-bg-hover"
                      : "border-border bg-bg-secondary hover:bg-bg-hover"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Checkbox
                      checked={checked}
                      disabled={detecting}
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
              disabled={detecting || selectedTargets.length === 0}
              onClick={() => void confirmScanPermission(selectedTargets)}
            >
              {detecting
                ? "Detecting Drives..."
                : `Allow & Scan (${selectedTargets.length})`}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
