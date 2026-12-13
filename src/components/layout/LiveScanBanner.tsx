import { Pause, Play, Square } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatDuration, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function LiveScanBanner() {
  const {
    activeScanId,
    scanProgress,
    pauseActiveScan,
    resumeActiveScan,
    cancelActiveScan,
  } = useStorageStore();

  if (!activeScanId || !scanProgress) return null;
  if (
    scanProgress.status !== "running" &&
    scanProgress.status !== "paused"
  ) {
    return null;
  }

  const isPaused = scanProgress.status === "paused";

  return (
    <div className="border-b border-border-divider bg-bg-secondary px-6 py-3">
      <div className="mx-auto max-w-6xl space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-text-primary animate-pulse" />
              <span className="text-xs font-medium text-text-primary">
                {isPaused ? "Scan Paused" : scanProgress.phase}
              </span>
              <span className="text-xs text-text-muted">
                · {formatNumber(scanProgress.filesScanned)} files ·{" "}
                {formatNumber(scanProgress.foldersScanned)} folders ·{" "}
                {formatBytes(scanProgress.bytesAnalyzed)}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[11px] text-text-secondary">
              {scanProgress.currentFolder || "Preparing filesystem walk..."}
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-text-secondary">
            <span>{Math.round(scanProgress.speedFilesPerSec)} files/s</span>
            {scanProgress.etaSeconds != null && (
              <span>ETA ~{formatDuration(scanProgress.etaSeconds * 1000)}</span>
            )}
            {scanProgress.permissionErrors > 0 && (
              <span>{scanProgress.permissionErrors} permission errors</span>
            )}
            <div className="flex items-center gap-1.5">
              {isPaused ? (
                <Button size="sm" variant="primary" onClick={resumeActiveScan}>
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={pauseActiveScan}>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={cancelActiveScan}>
                <Square className="h-3.5 w-3.5" />
                Cancel
              </Button>
            </div>
          </div>
        </div>

        {/* Indeterminate sleek monochrome activity bar */}
        <div className="relative h-1 w-full overflow-hidden rounded-full bg-bg-card">
          <div
            className={`h-full bg-progress-bar transition-all ${
              isPaused ? "w-1/2 opacity-50" : "w-1/3 animate-[pulse_1.4s_ease-in-out_infinite]"
            }`}
          />
        </div>
      </div>
    </div>
  );
}
