import { useEffect } from "react";
import { FolderOpen, History, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatDateTime, formatDuration, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function ScanHistoryPage() {
  const {
    user,
    scanHistory,
    cleanupHistory,
    refreshHistory,
    loadScanById,
    removeScanHistory,
    snapshotResult,
  } = useStorageStore();

  useEffect(() => {
    if (user?.id) {
      void refreshHistory();
    }
  }, [user?.id, refreshHistory]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-text-primary">
          Scan & Cleanup History
        </h1>
        <p className="mt-1 text-xs text-text-secondary">
          MongoDB log of completed filesystem scans and file cleanup actions.
        </p>
      </div>

      {/* Scan History */}
      <Card>
        <CardHeader>
          <CardTitle>Past Scans ({scanHistory.length})</CardTitle>
          <CardDescription>
            Load any previous scan snapshot to inspect its duplicates, large files, and folder tree.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {scanHistory.length === 0 ? (
            <div className="py-8 text-center text-xs text-text-muted">
              <History className="mx-auto h-6 w-6 mb-2" />
              No scan history recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-border-divider">
              {scanHistory.map((item) => {
                const isCurrent = snapshotResult?.summary.scanId === item.scanId;
                return (
                  <div
                    key={item.scanId}
                    className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-text-primary capitalize">
                          {item.mode} Scan
                        </span>
                        <Badge variant={isCurrent ? "solid" : "default"}>
                          {isCurrent ? "Loaded" : item.status}
                        </Badge>
                        <span className="text-text-muted">
                          {formatDateTime(item.finishedAt)}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-text-muted truncate">
                        {item.targets.join(", ")}
                      </p>
                      <p className="text-text-secondary">
                        {formatNumber(item.filesScanned)} files ·{" "}
                        {formatBytes(item.totalBytesAnalyzed)} ·{" "}
                        {formatDuration(item.durationMs)} ·{" "}
                        {formatBytes(item.potentiallyRecoverableBytes)} recoverable
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void loadScanById(item.scanId);
                        }}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Load Snapshot
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void removeScanHistory(item.scanId)}
                        title="Remove from history"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cleanup History */}
      <Card>
        <CardHeader>
          <CardTitle>Cleanup History ({cleanupHistory.length})</CardTitle>
          <CardDescription>
            Audited record of files moved to the Recycle Bin or permanently removed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {cleanupHistory.length === 0 ? (
            <p className="py-6 text-center text-xs text-text-muted">
              No cleanup actions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-border-divider">
              {cleanupHistory.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-4 py-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-text-primary">
                        {formatNumber(rec.filesDeleted)} file(s){" "}
                        {rec.permanent ? "permanently deleted" : "recycled"}
                      </span>
                      <Badge variant="outline">{rec.source}</Badge>
                    </div>
                    <p className="mt-0.5 text-text-muted">
                      {formatDateTime(rec.executedAt)}
                      {rec.filesFailed > 0 ? ` · ${rec.filesFailed} failed` : ""}
                    </p>
                  </div>
                  <span className="font-medium text-text-primary">
                    +{formatBytes(rec.reclaimedBytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
