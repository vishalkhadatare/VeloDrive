import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  File,
  Folder,
  FolderOpen,
  HardDrive,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { formatBytes, formatDate, formatNumber } from "@/lib/utils";
import type { FolderContents } from "@/types/storage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

export function StorageAnalyzerPage() {
  const {
    drives,
    currentResult,
    settings,
    targetLocationPath,
    highlightedFilePath,
    clearTargetLocation,
  } = useStorageStore();

  const [currentPath, setCurrentPath] = useState<string>("");
  const [contents, setContents] = useState<FolderContents | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"size" | "name">("size");

  const isDark =
    settings.theme === "dark" ||
    (settings.theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const openDirectory = async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getFolderContents(
        path,
        currentResult?.summary.scanId
      );
      setCurrentPath(res.currentPath);
      setContents(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (targetLocationPath) {
      void openDirectory(targetLocationPath);
    } else if (!currentPath && drives.length > 0) {
      const firstAccessible = drives.find((d) => d.accessible) || drives[0];
      if (firstAccessible) {
        void openDirectory(firstAccessible.mountPoint);
      }
    }
  }, [drives, targetLocationPath]);

  const sortedFolders = [...(contents?.folders ?? [])].sort((a, b) =>
    sortBy === "size" ? b.sizeBytes - a.sizeBytes : a.name.localeCompare(b.name)
  );
  const sortedFiles = [...(contents?.files ?? [])].sort((a, b) => {
    if (highlightedFilePath) {
      const aMatch = a.path.toLowerCase() === highlightedFilePath.toLowerCase();
      const bMatch = b.path.toLowerCase() === highlightedFilePath.toLowerCase();
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
    }
    return sortBy === "size" ? b.sizeBytes - a.sizeBytes : a.name.localeCompare(b.name);
  });

  const chartData = sortedFolders.slice(0, 8).map((f) => ({
    name: f.name.length > 16 ? `${f.name.slice(0, 14)}…` : f.name,
    sizeBytes: f.sizeBytes,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Storage Analyzer
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Browse local drives, inspect folder trees, and rank the largest folders and files.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={sortBy === "size" ? "primary" : "outline"}
            onClick={() => setSortBy("size")}
          >
            Sort by Size
          </Button>
          <Button
            size="sm"
            variant={sortBy === "name" ? "primary" : "outline"}
            onClick={() => setSortBy("name")}
          >
            Sort by Name
          </Button>
        </div>
      </div>

      {/* Drives strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {drives.map((drive) => {
          const active = currentPath
            .toLowerCase()
            .startsWith(drive.mountPoint.toLowerCase());
          return (
            <button
              key={drive.mountPoint}
              type="button"
              disabled={!drive.accessible}
              onClick={() => void openDirectory(drive.mountPoint)}
              className={`rounded-lg border p-4 text-left transition-colors ${
                active
                  ? "border-text-primary bg-bg-hover"
                  : "border-border bg-bg-card hover:bg-bg-hover"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-text-primary">
                  <HardDrive className="h-4 w-4" />
                  {drive.mountPoint} {drive.name ? `(${drive.name})` : ""}
                </span>
                <span className="text-[11px] text-text-muted">
                  {drive.usagePercent.toFixed(0)}%
                </span>
              </div>
              <Progress value={drive.usagePercent} className="my-2.5" />
              <div className="flex justify-between text-[11px] text-text-secondary">
                <span>{formatBytes(drive.usedBytes)} used</span>
                <span>{formatBytes(drive.availableBytes)} free</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Folder Visualization + Explorer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border-divider pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <Button
                size="sm"
                variant="outline"
                disabled={!contents?.parentPath || loading}
                onClick={() =>
                  contents?.parentPath && void openDirectory(contents.parentPath)
                }
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Up
              </Button>
              <span className="truncate font-mono text-xs text-text-primary">
                {currentPath || "Select a drive"}
              </span>
            </div>
            {currentPath && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void api.revealInExplorer(currentPath)}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Explorer
              </Button>
            )}
          </CardHeader>

          <CardContent className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-text-secondary">
                Reading directory contents...
              </div>
            ) : error ? (
              <div className="p-8 text-center text-xs text-text-secondary">
                {error}
              </div>
            ) : (
              <div className="max-h-[480px] overflow-y-auto divide-y divide-border-divider">
                {sortedFolders.slice(0, 200).map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => {
                      clearTargetLocation();
                      void openDirectory(folder.path);
                    }}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left text-xs hover:bg-bg-hover transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Folder className="h-4 w-4 shrink-0 text-text-primary" />
                      <div className="min-w-0">
                        <p className="font-medium text-text-primary truncate">
                          {folder.name}
                        </p>
                        {folder.fileCount > 0 && (
                          <p className="text-[11px] text-text-muted">
                            {formatNumber(folder.fileCount)} indexed files
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-text-secondary">
                      <span className="font-medium text-text-primary">
                        {folder.sizeBytes > 0
                          ? formatBytes(folder.sizeBytes)
                          : "Browse"}
                      </span>
                      <ChevronRight className="h-4 w-4 text-text-muted" />
                    </div>
                  </button>
                ))}

                {sortedFiles.slice(0, 200).map((file) => {
                  const isHighlighted =
                    Boolean(highlightedFilePath) &&
                    file.path.toLowerCase() === highlightedFilePath!.toLowerCase();
                  return (
                    <div
                      key={file.path}
                      className={`flex items-center justify-between gap-4 px-5 py-2.5 text-xs transition-colors ${
                        isHighlighted
                          ? "bg-[#4285F4]/12 ring-1 ring-inset ring-[#4285F4]/40"
                          : "hover:bg-bg-hover/40"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <File
                          className={`h-4 w-4 shrink-0 ${
                            isHighlighted ? "text-[#4285F4]" : "text-text-muted"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="font-medium text-text-primary truncate">
                              {file.name}
                            </p>
                            {isHighlighted && (
                              <span className="shrink-0 rounded-full bg-[#4285F4]/15 px-2 py-0.5 text-[10px] font-medium text-[#4285F4]">
                                Located File
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-text-muted truncate">
                            {file.category} · {formatDate(file.modifiedAt)} · {file.path}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-medium text-text-primary tabular-nums">
                          {formatBytes(file.sizeBytes)}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void api.revealInExplorer(file.path)}
                          title="Show in Windows Explorer"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {sortedFolders.length === 0 && sortedFiles.length === 0 && (
                  <div className="p-8 text-center text-xs text-text-muted">
                    This folder is empty or inaccessible.
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right column: Folder chart & category summary */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Subfolder Distribution</CardTitle>
              <CardDescription>
                {currentResult
                  ? "Ranked from scan index"
                  : "Run a scan to populate folder sizes"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chartData.some((d) => d.sizeBytes > 0) ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartData}
                      layout="vertical"
                      margin={{ top: 4, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={isDark ? "#3A3A3A" : "#E5E5E5"}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tickFormatter={(v) => formatBytes(Number(v), 0)}
                        tick={{
                          fill: isDark ? "#858585" : "#8A8A8A",
                          fontSize: 10,
                        }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={90}
                        tick={{
                          fill: isDark ? "#B4B4B4" : "#606060",
                          fontSize: 11,
                        }}
                        axisLine={false}
                        tickLine={false}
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
                        formatter={(v) => [formatBytes(Number(v)), "Size"]}
                      />
                      <Bar
                        dataKey="sizeBytes"
                        fill={isDark ? "#E5E5E5" : "#171717"}
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-10 text-center text-xs text-text-muted">
                  No subfolder size metrics available for this directory yet.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Storage by File Type</CardTitle>
              <CardDescription>From latest scan</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {(currentResult?.categories ?? []).map((c) => (
                <div
                  key={c.category}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="text-text-secondary">{c.label}</span>
                  <span className="font-medium text-text-primary">
                    {formatBytes(c.sizeBytes)}
                  </span>
                </div>
              ))}
              {!currentResult && (
                <p className="text-xs text-text-muted">
                  Run a scan to break down file types.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
