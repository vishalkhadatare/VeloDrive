import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, FolderPlus, HardDrive, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { getSafeDuplicateSummary } from "@/lib/duplicateSafety";
import { formatBytes, formatDuration, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { CircularScanRing } from "@/components/scan/CircularScanRing";

export function QuickScanPage() {
  const {
    drives,
    defaultLocations,
    settingsLoaded,
    currentResult,
    setActivePage,
    openDeletionModal,
  } = useStorageStore();

  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const safeDupSummary = getSafeDuplicateSummary(currentResult?.duplicateGroups);

  useEffect(() => {
    const accessibleDrives = drives
      .filter((d) => d.accessible)
      .map((d) => d.mountPoint);
    const merged = Array.from(new Set([...accessibleDrives, ...defaultLocations]));
    if (merged.length > 0 && selectedTargets.length === 0) {
      setSelectedTargets(merged);
    }
  }, [drives, defaultLocations]);

  const toggleTarget = (path: string) => {
    setSelectedTargets((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleAddFolder = async () => {
    const picked = await api.pickFolder();
    if (picked && !selectedTargets.includes(picked)) {
      setSelectedTargets((prev) => [...prev, picked]);
    }
  };

  const driveMounts = drives.map((d) => d.mountPoint);
  const allTargets = Array.from(
    new Set([...driveMounts, ...defaultLocations, ...selectedTargets])
  );
  const quickSummary =
    currentResult?.summary.mode === "quick" ? currentResult.summary : null;
  const driveStats = currentResult?.driveStats ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">
          Quick Scan
        </h1>
        <p className="mt-0.5 text-xs text-text-secondary">
          Scan accessible drives for duplicates, large files, and temporary clutter.
        </p>
      </div>

      {/* Centered Circular Progress Ring */}
      <CircularScanRing targets={selectedTargets} />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-sm">Target Drives</CardTitle>
            <CardDescription className="text-xs">
              Select local drives or custom folders to include in the scan.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => void handleAddFolder()}>
            <FolderPlus className="h-3.5 w-3.5" />
            Add Folder
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!settingsLoaded && allTargets.length === 0 && (
            <>
              <div className="h-[68px] animate-pulse rounded-2xl border border-border bg-bg-secondary/70" />
              <div className="h-[68px] animate-pulse rounded-2xl border border-border bg-bg-secondary/70" />
            </>
          )}
          {allTargets.map((loc) => {
            const checked = selectedTargets.includes(loc);
            const matchedDrive = drives.find((d) => d.mountPoint === loc);
            const matchedStat = driveStats.find(
              (s) => s.drive.toLowerCase() === loc.toLowerCase()
            );
            const isDriveRoot = /^[A-Za-z]:\\?$/.test(loc) || loc === "/";
            return (
              <div
                key={loc}
                className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors ${
                  checked
                    ? "border-text-primary/40 bg-bg-hover/40"
                    : "border-border bg-bg-secondary/60"
                }`}
              >
                <label className="flex items-center gap-3 cursor-pointer min-w-0 flex-1">
                  <Checkbox
                    checked={checked}
                    disabled={matchedDrive ? !matchedDrive.accessible : false}
                    onCheckedChange={() => toggleTarget(loc)}
                  />
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-bg-card">
                    <HardDrive className="h-4 w-4 text-text-primary stroke-[1.75]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-text-primary">
                        {loc}
                        {matchedDrive?.name ? ` (${matchedDrive.name})` : ""}
                      </span>
                      {matchedDrive && (
                        <span className="shrink-0 text-[11px] font-medium tabular-nums text-text-muted">
                          {Math.round(matchedDrive.usagePercent)}%
                        </span>
                      )}
                    </div>
                    {matchedDrive ? (
                      <>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-bg-secondary border border-border/60">
                          <div
                            className="h-full rounded-full aurora-4color"
                            style={{
                              width: `${Math.min(100, Math.round(matchedDrive.usagePercent))}%`,
                            }}
                          />
                        </div>
                        <span className="mt-1 text-[11px] tabular-nums text-text-muted block">
                          {formatBytes(matchedDrive.availableBytes)} free of{" "}
                          {formatBytes(matchedDrive.totalBytes)}
                          {matchedStat
                            ? ` · ${formatNumber(matchedStat.filesScanned)} files`
                            : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-text-muted block">
                        Local volume
                      </span>
                    )}
                  </div>
                </label>
                {!isDriveRoot && !driveMounts.includes(loc) && !defaultLocations.includes(loc) && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedTargets((prev) => prev.filter((p) => p !== loc))
                    }
                    className="rounded-full p-1.5 text-text-muted hover:bg-bg-hover hover:text-text-primary"
                    aria-label="Remove folder"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {driveStats.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Scanned Breakdown by Drive</CardTitle>
            <CardDescription>
              Accurate file and folder metrics scanned across each local drive
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {driveStats.map((ds) => (
              <div
                key={ds.drive}
                className="rounded-xl border border-border bg-bg-secondary/70 p-3.5 space-y-1.5 backdrop-blur-md"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-medium text-text-primary">
                    <HardDrive className="h-4 w-4 text-text-secondary" />
                    {ds.drive}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-text-primary">
                    {formatBytes(ds.bytesAnalyzed)}
                  </span>
                </div>
                <p className="text-[11px] tabular-nums text-text-muted">
                  {formatNumber(ds.filesScanned)} files ·{" "}
                  {formatNumber(ds.foldersScanned)} folders ·{" "}
                  {formatNumber(ds.largeFilesCount)} large ·{" "}
                  {formatNumber(ds.duplicateFilesCount)} duplicates
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {quickSummary && currentResult && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-text-primary" />
                <CardTitle>Latest Quick Scan Result</CardTitle>
              </div>
              <CardDescription>
                Completed in {formatDuration(quickSummary.durationMs)} ·{" "}
                {formatNumber(quickSummary.filesScanned)} files across{" "}
                {formatNumber(quickSummary.foldersScanned)} folders
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-bg-secondary/70 p-3 backdrop-blur-md">
                  <p className="text-[11px] text-text-muted">Analyzed Volume</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">
                    {formatBytes(quickSummary.totalBytesAnalyzed)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-bg-secondary/70 p-3 backdrop-blur-md">
                  <p className="text-[11px] text-text-muted">Safe Duplicates (No Drivers/OS)</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">
                    {formatNumber(safeDupSummary.surplusCount)} (
                    {formatBytes(safeDupSummary.totalRecoverableBytes)})
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-bg-secondary/70 p-3 backdrop-blur-md">
                  <p className="text-[11px] text-text-muted">Large Files</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">
                    {formatNumber(quickSummary.largeFilesCount)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-bg-secondary/70 p-3 backdrop-blur-md">
                  <p className="text-[11px] text-text-muted">Safe Temp Files</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">
                    {formatNumber(quickSummary.tempFilesCount)} (
                    {formatBytes(quickSummary.tempBytes)})
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setActivePage("cleanup-center")}
                >
                  Open Cleanup Center
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActivePage("duplicates")}
                >
                  Show Duplicate Files ({formatNumber(safeDupSummary.surplusCount)})
                </Button>
                {safeDupSummary.surplusCount > 0 && (
                  <Button
                    size="sm"
                    className="vd-clean-btn"
                    onClick={() =>
                      openDeletionModal(
                        safeDupSummary.surplusFiles.map((f) => f.path),
                        safeDupSummary.totalRecoverableBytes,
                        "duplicate-finder"
                      )
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete All Duplicates ({formatNumber(safeDupSummary.surplusCount)})
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActivePage("large-files")}
                >
                  Inspect Large Files
                </Button>
              </div>
            </CardContent>
          </Card>

          {currentResult.errors.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-text-secondary" />
                  <CardTitle>
                    Skipped & Permission Notices ({currentResult.errors.length})
                  </CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <div className="max-h-48 overflow-y-auto divide-y divide-border-divider text-xs">
                  {currentResult.errors.slice(0, 50).map((err, i) => (
                    <div key={`${err.path}-${i}`} className="py-2">
                      <p className="font-mono text-[11px] text-text-primary truncate">
                        {err.path}
                      </p>
                      <p className="text-text-muted">{err.reason}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
