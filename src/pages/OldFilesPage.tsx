import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, FolderOpen, Info, Search, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatDate, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const AGE_PRESETS = [
  { label: "30+ days", days: 30 },
  { label: "90+ days", days: 90 },
  { label: "180+ days", days: 180 },
  { label: "1+ year", days: 365 },
];

const PAGE_SIZE = 60;

export function OldFilesPage() {
  const {
    currentResult,
    selectedForDeletion,
    toggleFileSelection,
    openDeletionModal,
    setActivePage,
    navigateToFileLocation,
  } = useStorageStore();

  const [daysFilter, setDaysFilter] = useState<number>(90);
  const [useCustomRange, setUseCustomRange] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const oldFiles = currentResult?.oldFiles ?? [];

  const filtered = useMemo(() => {
    const nowSecs = Math.floor(Date.now() / 1000);
    const q = search.trim().toLowerCase();

    return oldFiles.filter((f) => {
      const refTimestamp =
        f.accessReliable && f.accessedAt ? f.accessedAt : f.modifiedAt;

      if (useCustomRange) {
        if (fromDate) {
          const minSecs = Math.floor(new Date(fromDate).getTime() / 1000);
          if (refTimestamp < minSecs) return false;
        }
        if (toDate) {
          const maxSecs = Math.floor(new Date(toDate).getTime() / 1000) + 86399;
          if (refTimestamp > maxSecs) return false;
        }
      } else {
        const cutoff = nowSecs - daysFilter * 86400;
        if (refTimestamp > cutoff) return false;
      }

      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
      );
    });
  }, [oldFiles, daysFilter, useCustomRange, fromDate, toDate, search]);

  useEffect(() => {
    setPage(1);
  }, [daysFilter, useCustomRange, fromDate, toDate, search, oldFiles.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const visibleFiles = useMemo(
    () => filtered.slice(startIdx, startIdx + PAGE_SIZE),
    [filtered, startIdx]
  );

  const selectedInView = filtered.filter(
    (f) => !f.isProtected && f.path in selectedForDeletion
  );
  const selectedBytes = selectedInView.reduce((acc, f) => acc + f.sizeBytes, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Old & Potentially Unused Files
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Files with older modification or access timestamps for manual review.
          </p>
        </div>

        {selectedInView.length > 0 && (
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              openDeletionModal(
                selectedInView.map((f) => f.path),
                selectedBytes,
                "old-files"
              )
            }
          >
            <Trash2 className="h-3.5 w-3.5" />
            Review & Delete ({formatNumber(selectedInView.length)} ·{" "}
            {formatBytes(selectedBytes)})
          </Button>
        )}
      </div>

      {/* Explicit safety notice */}
      <div className="flex items-start gap-3 rounded-lg border border-border bg-bg-secondary p-4 text-xs text-text-secondary">
        <Info className="h-4 w-4 shrink-0 text-text-primary mt-0.5" />
        <div className="space-y-1">
          <p className="font-medium text-text-primary">
            Important: An old file is not necessarily unnecessary.
          </p>
          <p>
            StorageX never automatically deletes old files. System files,
            VeloDrive never automatically deletes old files. System files,
            application binaries, active project repositories, and databases are
            marked protected. Always verify before moving any file to the Recycle
            Bin.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {AGE_PRESETS.map((preset) => (
            <Button
              key={preset.days}
              size="sm"
              variant={
                !useCustomRange && daysFilter === preset.days
                  ? "primary"
                  : "outline"
              }
              onClick={() => {
                setUseCustomRange(false);
                setDaysFilter(preset.days);
              }}
            >
              {preset.label}
            </Button>
          ))}
          <Button
            size="sm"
            variant={useCustomRange ? "primary" : "outline"}
            onClick={() => setUseCustomRange(!useCustomRange)}
          >
            Custom Date Range
          </Button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
          <Input
            placeholder="Search files..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {useCustomRange && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-bg-secondary p-3 text-xs">
          <span className="text-text-secondary">From:</span>
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-8 w-44"
          />
          <span className="text-text-secondary">To:</span>
          <Input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-8 w-44"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <Clock className="mx-auto h-6 w-6 text-text-muted mb-2" />
          <p className="text-sm font-medium text-text-primary">
            {oldFiles.length === 0
              ? "No old file candidates scanned yet"
              : "No files match the selected age range"}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Run a scan to inspect file modification and access timestamps.
          </p>
          {oldFiles.length === 0 && (
            <Button
              size="sm"
              variant="primary"
              className="mt-4"
              onClick={() => setActivePage("quick-scan")}
            >
              Run Scan
            </Button>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-divider bg-bg-secondary text-text-secondary">
                <tr>
                  <th className="w-10 px-4 py-3" />
                  <th className="px-4 py-3 font-medium">File & Location</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Last Modified</th>
                  <th className="px-4 py-3 font-medium">Last Accessed</th>
                  <th className="px-4 py-3 font-medium text-right">Size</th>
                  <th className="px-4 py-3 text-right font-medium">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-divider">
                {visibleFiles.map((file) => {
                  const checked = file.path in selectedForDeletion;
                  return (
                    <tr
                      key={file.path}
                      className="hover:bg-bg-hover/60 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <Checkbox
                          checked={checked}
                          disabled={file.isProtected}
                          onCheckedChange={() =>
                            toggleFileSelection(file.path, file.sizeBytes)
                          }
                        />
                      </td>
                      <td className="px-4 py-3 max-w-md">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-text-primary truncate">
                            {file.name}
                          </span>
                          {file.isProtected && (
                            <Badge variant="outline">Protected</Badge>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-text-muted truncate">
                          {file.path}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge>{file.category}</Badge>
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {formatDate(file.modifiedAt)}
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {file.accessReliable && file.accessedAt
                          ? formatDate(file.accessedAt)
                          : "Unreliable / N/A"}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-text-primary whitespace-nowrap">
                        {formatBytes(file.sizeBytes)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigateToFileLocation(file.path)}
                          title="Go to file location"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-divider px-4 py-2.5 text-xs">
              <span className="text-text-secondary tabular-nums">
                Showing {formatNumber(startIdx + 1)}–
                {formatNumber(Math.min(startIdx + PAGE_SIZE, filtered.length))} of{" "}
                {formatNumber(filtered.length)} files
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <span className="px-2 tabular-nums text-text-muted">
                  Page {safePage} / {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
