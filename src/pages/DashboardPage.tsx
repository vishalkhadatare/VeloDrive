import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Clock,
  Copy,
  FileBarChart2,
  Folder,
  HardDrive,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { getSafeDuplicateSummary } from "@/lib/duplicateSafety";
import { formatBytes, formatDateTime, formatDuration, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CircularScanRing } from "@/components/scan/CircularScanRing";

const GEMINI_CHART_COLORS = [
  "#4285F4",
  "#EA4335",
  "#FBBC05",
  "#34A853",
  "#7B6EF6",
  "#38BDF8",
  "#F97316",
  "#2DD4BF",
];

export function DashboardPage() {
  const {
    drives,
    currentResult,
    scanHistory,
    activeScanId,
    requestQuickScanPermission,
    setActivePage,
    openDeletionModal,
    settings,
  } = useStorageStore();

  const totalStorage = drives.reduce((acc, d) => acc + d.totalBytes, 0);
  const usedStorage = drives.reduce((acc, d) => acc + d.usedBytes, 0);
  const availableStorage = drives.reduce((acc, d) => acc + d.availableBytes, 0);
  const usagePct = totalStorage > 0 ? (usedStorage / totalStorage) * 100 : 0;

  const isDark =
    settings.theme === "dark" ||
    (settings.theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const shades = GEMINI_CHART_COLORS;

  const summary = currentResult?.summary;
  const safeDupSummary = getSafeDuplicateSummary(currentResult?.duplicateGroups);
  const categories = currentResult?.categories ?? [];
  const largestFolders = currentResult?.largestFolders ?? [];
  const driveStats = currentResult?.driveStats ?? [];

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Storage Overview
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Real-time local drive telemetry, file breakdown, and safe reclaimable space.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => setActivePage("deep-scan")}
          >
            <Search className="h-4 w-4" />
            Deep Scan
          </Button>
          <Button
            variant="primary"
            disabled={Boolean(activeScanId)}
            onClick={() => requestQuickScanPermission()}
          >
            <Zap className="h-4 w-4" />
            Quick Scan
          </Button>
        </div>
      </div>

      {/* Centered Circular Quick Scan Progress */}
      <CircularScanRing compact />

      {/* Top Real Drive Capacity Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="relative overflow-hidden">
          <div className="h-[2px] w-full bg-gradient-to-r from-[#4285F4]/70 to-transparent" />
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4285F4]" />
              Total Storage
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">
              {formatBytes(totalStorage)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted">
            Across {drives.length} local volume{drives.length === 1 ? "" : "s"}
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <div className="h-[2px] w-full bg-gradient-to-r from-[#FBBC05]/70 to-transparent" />
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FBBC05]" />
              Used Storage
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">
              {formatBytes(usedStorage)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Progress value={usagePct} />
            <p className="text-xs text-text-muted tabular-nums">
              {usagePct.toFixed(1)}% capacity utilized
            </p>
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <div className="h-[2px] w-full bg-gradient-to-r from-[#34A853]/70 to-transparent" />
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#34A853]" />
              Available Storage
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">
              {formatBytes(availableStorage)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted tabular-nums">
            {(100 - usagePct).toFixed(1)}% free space remaining
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <div className="h-[2px] w-full bg-gradient-to-r from-[#EA4335]/70 to-transparent" />
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EA4335]" />
              Potentially Recoverable
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tracking-tight tabular-nums">
              {summary ? formatBytes(summary.potentiallyRecoverableBytes) : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted">
            {summary
              ? "Duplicates + safe temporary files"
              : "Run a scan to calculate"}
          </CardContent>
        </Card>
      </div>

      {/* Scan Telemetry Row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Files Scanned</p>
          <p className="mt-1 text-base font-semibold text-text-primary">
            {summary ? formatNumber(summary.filesScanned) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Folders Scanned</p>
          <p className="mt-1 text-base font-semibold text-text-primary">
            {summary ? formatNumber(summary.foldersScanned) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Safe Duplicate Files</p>
          <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">
            {summary ? formatNumber(safeDupSummary.surplusCount) : "—"}
          </p>
          <p className="mt-0.5 text-[10px] text-text-muted">Excl. drivers &amp; OS</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Duplicate Storage</p>
          <p className="mt-1 text-base font-semibold tabular-nums text-text-primary">
            {summary ? formatBytes(safeDupSummary.totalRecoverableBytes) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Large Files</p>
          <p className="mt-1 text-base font-semibold text-text-primary">
            {summary ? formatNumber(summary.largeFilesCount) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Potentially Unused</p>
          <p className="mt-1 text-base font-semibold text-text-primary">
            {summary ? formatNumber(summary.oldFilesCount) : "—"}
          </p>
        </Card>
      </div>

      {/* Large Monochrome Storage Usage Visualization + Drives Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Storage by Category</CardTitle>
            <CardDescription>
              {summary
                ? `Analyzed ${formatBytes(summary.totalBytesAnalyzed)} in ${formatDuration(summary.durationMs)}`
                : "Run a Quick Scan or Deep Scan to analyze category consumption"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length > 0 ? (
              <div className="space-y-5">
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categories}
                      margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={isDark ? "#3A3A3A" : "#E5E5E5"}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{
                          fill: isDark ? "#B4B4B4" : "#606060",
                          fontSize: 11,
                        }}
                        axisLine={{ stroke: isDark ? "#414141" : "#E5E5E5" }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => formatBytes(Number(v), 0)}
                        tick={{
                          fill: isDark ? "#858585" : "#8A8A8A",
                          fontSize: 11,
                        }}
                        axisLine={false}
                        tickLine={false}
                        width={68}
                      />
                      <RechartsTooltip
                        cursor={{ fill: isDark ? "#2A2A2A" : "#F1F1F1" }}
                        contentStyle={{
                          backgroundColor: isDark ? "#303030" : "#FFFFFF",
                          borderColor: isDark ? "#414141" : "#E5E5E5",
                          borderRadius: "8px",
                          color: isDark ? "#FFFFFF" : "#171717",
                          fontSize: "12px",
                        }}
                        formatter={(value) => [formatBytes(Number(value)), "Size"]}
                      />
                      <Bar dataKey="sizeBytes" radius={[4, 4, 0, 0]}>
                        {categories.map((entry, idx) => (
                          <Cell
                            key={entry.category}
                            fill={shades[idx % shades.length]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Category list */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {categories.map((cat) => (
                    <div
                      key={cat.category}
                      className="rounded-md border border-border bg-bg-secondary p-3"
                    >
                      <p className="text-xs font-medium text-text-primary truncate">
                        {cat.label}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-text-primary">
                        {formatBytes(cat.sizeBytes)}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatNumber(cat.fileCount)} files
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center rounded-md border border-dashed border-border bg-bg-secondary text-center p-6">
                <Sparkles className="h-6 w-6 text-text-muted mb-2" />
                <p className="text-sm font-medium text-text-primary">
                  No scan data recorded yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-text-secondary">
                  Start a Quick Scan to inspect common user folders, detect duplicates,
                  and visualize storage usage by file category.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-4"
                  disabled={Boolean(activeScanId)}
                  onClick={() => requestQuickScanPermission()}
                >
                  <Zap className="h-3.5 w-3.5" />
                  Run Quick Scan
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Local Drives */}
        <Card>
          <CardHeader>
            <CardTitle>Local Volumes</CardTitle>
            <CardDescription>Live filesystem capacity</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {drives.map((drive) => {
              const scannedDrive = driveStats.find(
                (ds) => ds.drive.toLowerCase() === drive.mountPoint.toLowerCase()
              );
              return (
                <div
                  key={drive.mountPoint}
                  className="rounded-md border border-border bg-bg-secondary p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <HardDrive className="h-4 w-4 shrink-0 text-text-secondary" />
                      <span className="text-xs font-medium text-text-primary truncate">
                        {drive.mountPoint}{" "}
                        {drive.name ? `· ${drive.name}` : ""}
                      </span>
                    </div>
                    <span className="text-[11px] text-text-muted">
                      {drive.fileSystem || "NTFS"}
                    </span>
                  </div>
                  <Progress value={drive.usagePercent} />
                  <div className="flex items-center justify-between text-[11px] text-text-secondary">
                    <span>{formatBytes(drive.usedBytes)} used</span>
                    <span>{formatBytes(drive.availableBytes)} free</span>
                  </div>
                  {scannedDrive && (
                    <p className="text-[10px] text-text-muted pt-0.5 border-t border-border-divider">
                      Scanned: {formatNumber(scannedDrive.filesScanned)} files ·{" "}
                      {formatBytes(scannedDrive.bytesAnalyzed)} analyzed
                    </p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Largest Folders & Recent Scan Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Largest Folders</CardTitle>
              <CardDescription>Top directories from latest scan</CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setActivePage("storage-analyzer")}
            >
              Explore
            </Button>
          </CardHeader>
          <CardContent>
            {largestFolders.length > 0 ? (
              <div className="divide-y divide-border-divider">
                {largestFolders.slice(0, 8).map((folder) => (
                  <div
                    key={folder.path}
                    className="flex items-center justify-between gap-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="h-4 w-4 shrink-0 text-text-secondary" />
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">
                          {folder.name}
                        </p>
                        <p className="font-mono text-[11px] text-text-muted truncate">
                          {folder.path}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-medium text-text-primary">
                        {formatBytes(folder.sizeBytes)}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatNumber(folder.fileCount)} files
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-text-muted">
                No folder rankings available until a scan finishes.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Scan Activity</CardTitle>
              <CardDescription>Persisted in MongoDB</CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setActivePage("scan-history")}
            >
              View All
            </Button>
          </CardHeader>
          <CardContent>
            {scanHistory.length > 0 ? (
              <div className="divide-y divide-border-divider">
                {scanHistory.slice(0, 6).map((item) => (
                  <div
                    key={item.scanId}
                    className="flex items-center justify-between gap-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary capitalize">
                        {item.mode} Scan · {item.status}
                      </p>
                      <p className="text-[11px] text-text-muted truncate">
                        {formatDateTime(item.finishedAt)} ·{" "}
                        {formatNumber(item.filesScanned)} files
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-medium text-text-primary">
                        {formatBytes(item.potentiallyRecoverableBytes)}
                      </p>
                      <p className="text-[11px] text-text-muted">recoverable</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-text-muted">
                No scans recorded yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Action Shortcuts */}
      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-text-primary">
                  Safe Duplicate Files (No Drivers / OS)
                </p>
                <p className="mt-1 text-[11px] tabular-nums text-text-secondary">
                  {formatNumber(safeDupSummary.surplusCount)} removable files ·{" "}
                  {formatNumber(safeDupSummary.safeGroups.length)} groups ·{" "}
                  {formatBytes(safeDupSummary.totalRecoverableBytes)}
                </p>
              </div>
              <Copy className="h-4 w-4 shrink-0 text-text-secondary" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActivePage("duplicates")}
              >
                Show Duplicate Files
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
                  Delete All
                </Button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActivePage("large-files")}
            className="flex items-center justify-between rounded-lg border border-border bg-bg-card p-4 text-left hover:bg-bg-hover transition-colors"
          >
            <div>
              <p className="text-xs font-medium text-text-primary">
                Inspect Large Files
              </p>
              <p className="mt-1 text-[11px] text-text-secondary">
                {formatNumber(summary.largeFilesCount)} files exceeding threshold
              </p>
            </div>
            <FileBarChart2 className="h-4 w-4 text-text-secondary" />
          </button>

          <button
            type="button"
            onClick={() => setActivePage("old-files")}
            className="flex items-center justify-between rounded-lg border border-border bg-bg-card p-4 text-left hover:bg-bg-hover transition-colors"
          >
            <div>
              <p className="text-xs font-medium text-text-primary">
                Review Old & Unused Files
              </p>
              <p className="mt-1 text-[11px] text-text-secondary">
                {formatNumber(summary.oldFilesCount)} candidates identified
              </p>
            </div>
            <Clock className="h-4 w-4 text-text-secondary" />
          </button>
        </div>
      )}
    </div>
  );
}
