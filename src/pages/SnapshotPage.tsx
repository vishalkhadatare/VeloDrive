import { useMemo, useState } from "react";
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
  AlertTriangle,
  ArrowLeft,
  Clock,
  Copy,
  FileBarChart2,
  Folder,
  FolderOpen,
  History,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { getSafeDuplicateSummary } from "@/lib/duplicateSafety";
import { formatBytes, formatDate, formatDateTime, formatDuration, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";

const CATEGORY_COLORS = [
  "#4285F4",
  "#EA4335",
  "#FBBC05",
  "#34A853",
  "#6366F1",
  "#14B8A6",
  "#F97316",
  "#64748B",
];

type CleanupTab = "duplicates" | "large" | "temp" | "old";

/**
 * Dedicated `/snapshot` route rendering scan telemetry in charts and detailed deletion lists
 * without displaying any circular 100% progress overlay.
 */
export function SnapshotPage() {
  const {
    snapshotResult,
    scanHistory,
    selectedForDeletion,
    toggleFileSelection,
    openDeletionModal,
    openFolderOnLaptop,
    loadScanById,
    setActivePage,
  } = useStorageStore();

  const [tab, setTab] = useState<CleanupTab>("duplicates");

  const safeDupSummary = useMemo(
    () => getSafeDuplicateSummary(snapshotResult?.duplicateGroups),
    [snapshotResult?.duplicateGroups]
  );

  if (!snapshotResult) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-text-primary">
              Scan Snapshot Report
            </h1>
            <p className="mt-1 text-xs text-text-secondary">
              Select a previous scan from Scan History to view storage graphs and cleanup details.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setActivePage("scan-history")}>
              <History className="h-4 w-4" />
              Scan History
            </Button>
            <Button variant="primary" onClick={() => setActivePage("quick-scan")}>
              <Sparkles className="h-4 w-4" />
              Quick Scan (Idle)
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="py-12 text-center space-y-4">
            <p className="text-sm font-medium text-text-primary">
              No snapshot selected yet
            </p>
            <p className="text-xs text-text-secondary max-w-md mx-auto">
              Open Scan History or pick one of your recent scans below to view visual storage charts and exact files recommended for deletion.
            </p>
            {scanHistory.length > 0 && (
              <div className="mx-auto max-w-xl divide-y divide-border-divider rounded-2xl border border-border bg-bg-secondary/50 text-left">
                {scanHistory.slice(0, 5).map((item) => (
                  <div
                    key={item.scanId}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary capitalize">
                        {item.mode} Scan · {formatDateTime(item.finishedAt)}
                      </p>
                      <p className="text-[11px] text-text-muted truncate">
                        {formatNumber(item.filesScanned)} files ·{" "}
                        {formatBytes(item.totalBytesAnalyzed)} ·{" "}
                        {formatBytes(item.potentiallyRecoverableBytes)} recoverable
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void loadScanById(item.scanId)}
                    >
                      Open Graph Report
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  const { summary, categories, largestFolders, largeFiles, oldFiles, tempCandidates } =
    snapshotResult;

  const largeBytesTotal = largeFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
  const oldBytesTotal = oldFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
  const tempBytesTotal = tempCandidates.reduce((acc, t) => acc + t.sizeBytes, 0);

  const categoryChartData = categories.map((c) => ({
    name: c.label.replace(" & Installers", "").replace(" Files", ""),
    sizeMB: Number((c.sizeBytes / (1024 * 1024)).toFixed(2)),
    bytes: c.sizeBytes,
    files: c.fileCount,
  }));

  const cleanupImpactData = [
    {
      name: "Safe Duplicates",
      sizeMB: Number((safeDupSummary.totalRecoverableBytes / (1024 * 1024)).toFixed(2)),
      bytes: safeDupSummary.totalRecoverableBytes,
      count: safeDupSummary.surplusCount,
      color: "#4285F4",
    },
    {
      name: "Large Files",
      sizeMB: Number((largeBytesTotal / (1024 * 1024)).toFixed(2)),
      bytes: largeBytesTotal,
      count: largeFiles.length,
      color: "#FBBC05",
    },
    {
      name: "Temp Files",
      sizeMB: Number((tempBytesTotal / (1024 * 1024)).toFixed(2)),
      bytes: tempBytesTotal,
      count: tempCandidates.length,
      color: "#34A853",
    },
    {
      name: "Old Files",
      sizeMB: Number((oldBytesTotal / (1024 * 1024)).toFixed(2)),
      bytes: oldBytesTotal,
      count: oldFiles.length,
      color: "#EA4335",
    },
  ];

  const folderChartData = largestFolders.slice(0, 8).map((f) => ({
    name: f.name.length > 18 ? `${f.name.slice(0, 18)}…` : f.name,
    fullPath: f.path,
    sizeMB: Number((f.sizeBytes / (1024 * 1024)).toFixed(2)),
    bytes: f.sizeBytes,
    fileCount: f.fileCount,
  }));

  const duplicateRows = safeDupSummary.safeGroups.flatMap((grp) => {
    const sorted = [...grp.files].sort((a, b) => a.modifiedAt - b.modifiedAt);
    // Keep index 0 as original copy, list surplus copies as cleanup candidates
    return sorted.slice(1).map((f) => ({
      ...f,
      originalPath: sorted[0]?.path || "",
      copyCount: grp.files.length,
    }));
  });

  const selectedPaths = Object.keys(selectedForDeletion);
  const selectedTotalBytes = Object.values(selectedForDeletion).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-text-primary">
              Scan Snapshot Report
            </h1>
            <span className="rounded-full border border-border bg-bg-secondary px-2.5 py-0.5 text-[11px] font-medium capitalize text-text-secondary">
              {summary.mode} Scan
            </span>
          </div>
          <p className="mt-1 text-xs text-text-secondary">
            Completed {formatDateTime(summary.finishedAt)} · {formatDuration(summary.durationMs)} ·{" "}
            {summary.targets.join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setActivePage("scan-history")}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Scan History
          </Button>
          <Button variant="outline" size="sm" onClick={() => setActivePage("quick-scan")}>
            <Sparkles className="h-3.5 w-3.5" />
            Quick Scan (Idle)
          </Button>
          {selectedPaths.length > 0 && (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                openDeletionModal(selectedPaths, selectedTotalBytes, "snapshot-cleanup")
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected ({selectedPaths.length} · {formatBytes(selectedTotalBytes)})
            </Button>
          )}
        </div>
      </div>

      {/* KPI Metrics (No 100% progress overlay) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Files Scanned</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(summary.filesScanned)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted tabular-nums">
            Across {formatNumber(summary.foldersScanned)} folders
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Data Analyzed</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatBytes(summary.totalBytesAnalyzed)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted">
            Completed in {formatDuration(summary.durationMs)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Safe Duplicate Copies</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatNumber(safeDupSummary.surplusCount)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted tabular-nums">
            {formatBytes(safeDupSummary.totalRecoverableBytes)} recoverable (OS/drivers protected)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Needs Attention / Cleanup</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatBytes(safeDupSummary.totalRecoverableBytes + tempBytesTotal)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-text-muted tabular-nums">
            {formatNumber(safeDupSummary.surplusCount + tempCandidates.length)} safe cleanup items ·{" "}
            {formatNumber(largeFiles.length)} large files
          </CardContent>
        </Card>
      </div>

      {/* Graphical Overview: File Categories & Recoverable Cleanup Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Storage Breakdown by File Type (Graph)</CardTitle>
            <CardDescription>
              Distribution of scanned storage size (MB) across file categories.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid stroke="var(--divider-color)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={{ stroke: "var(--border-color)" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v} MB`}
                />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof categoryChartData)[number];
                    return (
                      <div className="rounded-xl border border-border bg-bg-card px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-text-primary">{d.name}</p>
                        <p className="text-text-secondary">
                          {formatBytes(d.bytes)} · {formatNumber(d.files)} files
                        </p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="sizeMB" radius={[6, 6, 0, 0]}>
                  {categoryChartData.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Files Recommended for Deletion (Graph)</CardTitle>
            <CardDescription>
              Visual comparison of recoverable duplicates, temporary clutter, large, and old files.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cleanupImpactData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid stroke="var(--divider-color)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={{ stroke: "var(--border-color)" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v} MB`}
                />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof cleanupImpactData)[number];
                    return (
                      <div className="rounded-xl border border-border bg-bg-card px-3 py-2 text-xs shadow-md">
                        <p className="font-semibold text-text-primary">{d.name}</p>
                        <p className="text-text-secondary">
                          {formatBytes(d.bytes)} · {formatNumber(d.count)} items
                        </p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="sizeMB" radius={[6, 6, 0, 0]}>
                  {cleanupImpactData.map((item, idx) => (
                    <Cell key={idx} fill={item.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Largest Folders Graph & Direct Laptop Folder Access */}
      {folderChartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Top Largest Folders (Graph &amp; Quick Folder Open)</CardTitle>
            <CardDescription>
              Heaviest folders detected during this scan. Click any folder icon to open its exact location on your laptop.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={folderChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid stroke="var(--divider-color)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "var(--text-muted)", fontSize: 10 }}
                    axisLine={{ stroke: "var(--border-color)" }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v} MB`}
                  />
                  <RechartsTooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload as (typeof folderChartData)[number];
                      return (
                        <div className="rounded-xl border border-border bg-bg-card px-3 py-2 text-xs shadow-md">
                          <p className="font-mono text-[11px] text-text-primary">{d.fullPath}</p>
                          <p className="text-text-secondary">
                            {formatBytes(d.bytes)} · {formatNumber(d.fileCount)} files
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="sizeMB" fill="#4285F4" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="divide-y divide-border-divider max-h-64 overflow-y-auto">
              {largestFolders.slice(0, 12).map((folder) => (
                <div
                  key={folder.path}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Folder className="h-4 w-4 shrink-0 text-text-secondary" />
                    <div className="min-w-0">
                      <p className="font-medium text-text-primary truncate">{folder.name}</p>
                      <p className="font-mono text-[10px] text-text-muted truncate">
                        {folder.path}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-medium tabular-nums text-text-primary">
                      {formatBytes(folder.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openFolderOnLaptop(folder.path)}
                      title="Open exact folder on laptop"
                      aria-label={`Open ${folder.path} on laptop`}
                      className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Previous Scan Details: What Needs to Be Deleted */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Detailed Deletion Recommendations from This Scan</CardTitle>
            <CardDescription>
              Review exact files needing deletion, check paths safely, or click the folder icon to open the exact location on your laptop.
            </CardDescription>
          </div>
          {safeDupSummary.surplusCount > 0 && tab === "duplicates" && (
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                openDeletionModal(
                  safeDupSummary.surplusFiles.map((f) => f.path),
                  safeDupSummary.totalRecoverableBytes,
                  "snapshot-duplicates"
                )
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete All Safe Duplicates ({formatBytes(safeDupSummary.totalRecoverableBytes)})
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab("duplicates")}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === "duplicates"
                  ? "border-text-primary bg-btn-primary text-btn-primary-text"
                  : "border-border bg-bg-secondary text-text-primary hover:bg-bg-hover"
              }`}
            >
              <Copy className="h-3.5 w-3.5" />
              Safe Duplicates ({formatNumber(duplicateRows.length)} ·{" "}
              {formatBytes(safeDupSummary.totalRecoverableBytes)})
            </button>
            <button
              type="button"
              onClick={() => setTab("large")}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === "large"
                  ? "border-text-primary bg-btn-primary text-btn-primary-text"
                  : "border-border bg-bg-secondary text-text-primary hover:bg-bg-hover"
              }`}
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              Large Files ({formatNumber(largeFiles.length)} · {formatBytes(largeBytesTotal)})
            </button>
            <button
              type="button"
              onClick={() => setTab("temp")}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === "temp"
                  ? "border-text-primary bg-btn-primary text-btn-primary-text"
                  : "border-border bg-bg-secondary text-text-primary hover:bg-bg-hover"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Temp Files ({formatNumber(tempCandidates.length)} · {formatBytes(tempBytesTotal)})
            </button>
            <button
              type="button"
              onClick={() => setTab("old")}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                tab === "old"
                  ? "border-text-primary bg-btn-primary text-btn-primary-text"
                  : "border-border bg-bg-secondary text-text-primary hover:bg-bg-hover"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Old &amp; Unused ({formatNumber(oldFiles.length)} · {formatBytes(oldBytesTotal)})
            </button>
          </div>

          {tab === "duplicates" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl border border-border bg-bg-secondary/70 px-3.5 py-2 text-xs text-text-secondary">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#34A853]" />
                <span>
                  Windows system files and drivers are excluded. At least one original copy is always preserved for every duplicate group.
                </span>
              </div>
              {duplicateRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-text-muted">
                  No surplus duplicate copies found in this snapshot.
                </p>
              ) : (
                <div className="divide-y divide-border-divider max-h-[380px] overflow-y-auto rounded-2xl border border-border">
                  {duplicateRows.slice(0, 200).map((f) => {
                    const checked = f.path in selectedForDeletion;
                    return (
                      <div
                        key={f.path}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-bg-hover/50"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleFileSelection(f.path, f.sizeBytes)}
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-text-primary truncate">{f.name}</p>
                            <p className="font-mono text-[10px] text-text-muted truncate">
                              {f.path}
                            </p>
                            <p className="text-[10px] text-text-secondary truncate">
                              Redundant copy ({f.copyCount} copies exist) · Keeps {f.originalPath}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-medium tabular-nums text-text-primary">
                            {formatBytes(f.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void openFolderOnLaptop(f.path)}
                            title="Open exact folder on laptop"
                            className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openDeletionModal([f.path], f.sizeBytes, "snapshot-duplicate")
                            }
                            title="Move copy to Recycle Bin"
                            className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-[#EA4335]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "large" && (
            <div className="divide-y divide-border-divider max-h-[380px] overflow-y-auto rounded-2xl border border-border">
              {largeFiles.length === 0 ? (
                <p className="py-8 text-center text-xs text-text-muted">
                  No large files exceeded the threshold in this scan.
                </p>
              ) : (
                largeFiles.slice(0, 200).map((f) => (
                  <div
                    key={f.path}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-bg-hover/50"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Checkbox
                        checked={f.path in selectedForDeletion}
                        onCheckedChange={() => toggleFileSelection(f.path, f.sizeBytes)}
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">{f.name}</p>
                        <p className="font-mono text-[10px] text-text-muted truncate">{f.path}</p>
                        <p className="text-[10px] text-text-secondary">
                          {f.category} · Modified {formatDate(f.modifiedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-medium tabular-nums text-text-primary">
                        {formatBytes(f.sizeBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void openFolderOnLaptop(f.path)}
                        title="Open exact folder on laptop"
                        className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openDeletionModal([f.path], f.sizeBytes, "snapshot-large")
                        }
                        title="Move to Recycle Bin"
                        className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-[#EA4335]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "temp" && (
            <div className="divide-y divide-border-divider max-h-[380px] overflow-y-auto rounded-2xl border border-border">
              {tempCandidates.length === 0 ? (
                <p className="py-8 text-center text-xs text-text-muted">
                  No temporary clutter candidates detected in this scan.
                </p>
              ) : (
                tempCandidates.slice(0, 200).map((t) => (
                  <div
                    key={t.path}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-bg-hover/50"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Checkbox
                        checked={t.path in selectedForDeletion}
                        onCheckedChange={() => toggleFileSelection(t.path, t.sizeBytes)}
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">{t.name}</p>
                        <p className="font-mono text-[10px] text-text-muted truncate">{t.path}</p>
                        <p className="text-[10px] text-text-secondary">
                          {t.sourceLabel} · Modified {formatDate(t.modifiedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-medium tabular-nums text-text-primary">
                        {formatBytes(t.sizeBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void openFolderOnLaptop(t.path)}
                        title="Open exact folder on laptop"
                        className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openDeletionModal([t.path], t.sizeBytes, "snapshot-temp")
                        }
                        title="Move to Recycle Bin"
                        className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-[#EA4335]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "old" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl border border-[#FBBC05]/35 bg-[#FBBC05]/10 px-3.5 py-2 text-xs text-text-primary">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#FBBC05]" />
                <span>
                  An older timestamp does not automatically mean a file is unnecessary — review carefully before deleting.
                </span>
              </div>
              <div className="divide-y divide-border-divider max-h-[380px] overflow-y-auto rounded-2xl border border-border">
                {oldFiles.length === 0 ? (
                  <p className="py-8 text-center text-xs text-text-muted">
                    No old unused file candidates found in this snapshot.
                  </p>
                ) : (
                  oldFiles.slice(0, 200).map((f) => (
                    <div
                      key={f.path}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-bg-hover/50"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Checkbox
                          checked={f.path in selectedForDeletion}
                          onCheckedChange={() => toggleFileSelection(f.path, f.sizeBytes)}
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-text-primary truncate">{f.name}</p>
                          <p className="font-mono text-[10px] text-text-muted truncate">{f.path}</p>
                          <p className="text-[10px] text-text-secondary">
                            Modified {formatDate(f.modifiedAt)}
                            {f.accessReliable && f.accessedAt
                              ? ` · Accessed ${formatDate(f.accessedAt)}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-medium tabular-nums text-text-primary">
                          {formatBytes(f.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void openFolderOnLaptop(f.path)}
                          title="Open exact folder on laptop"
                          className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openDeletionModal([f.path], f.sizeBytes, "snapshot-old")
                          }
                          title="Move to Recycle Bin"
                          className="rounded-full p-1.5 text-text-secondary hover:bg-bg-hover hover:text-[#EA4335]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
