import { useEffect, useMemo, useState } from "react";
import { CheckSquare, ChevronLeft, ChevronRight, Copy, FolderOpen, Search, ShieldCheck, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { getSafeDuplicateSummary } from "@/lib/duplicateSafety";
import { formatBytes, formatDate, formatNumber } from "@/lib/utils";
import type { FileCategory } from "@/types/storage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const CATEGORY_FILTERS: Array<{ id: "all" | FileCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "images", label: "Images" },
  { id: "videos", label: "Videos" },
  { id: "documents", label: "Documents" },
  { id: "audio", label: "Audio" },
  { id: "archives", label: "Archives" },
  { id: "other", label: "Other" },
];

const PAGE_SIZE = 30;

export function DuplicateFinderPage() {
  const {
    currentResult,
    selectedForDeletion,
    toggleFileSelection,
    selectMultipleFiles,
    deselectMultipleFiles,
    openDeletionModal,
    setActivePage,
  } = useStorageStore();

  const [categoryFilter, setCategoryFilter] = useState<"all" | FileCategory>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const safeOverall = useMemo(
    () => getSafeDuplicateSummary(currentResult?.duplicateGroups),
    [currentResult]
  );
  const groups = safeOverall.safeGroups;

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groups.filter((g) => {
      if (categoryFilter !== "all" && g.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return g.files.some(
        (f) =>
          f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
      );
    });
  }, [groups, categoryFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [categoryFilter, search, groups.length]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const visibleGroups = useMemo(
    () => filteredGroups.slice(startIdx, startIdx + PAGE_SIZE),
    [filteredGroups, startIdx]
  );

  const viewSummary = useMemo(
    () => getSafeDuplicateSummary(filteredGroups),
    [filteredGroups]
  );
  const totalRecoverable = viewSummary.totalRecoverableBytes;

  const selectedInView = useMemo(() => {
    const items: Array<{ path: string; sizeBytes: number }> = [];
    for (const g of filteredGroups) {
      for (const f of g.files) {
        if (f.path in selectedForDeletion) {
          items.push({ path: f.path, sizeBytes: f.sizeBytes });
        }
      }
    }
    return items;
  }, [filteredGroups, selectedForDeletion]);

  const selectedTotalBytes = selectedInView.reduce(
    (acc, i) => acc + i.sizeBytes,
    0
  );

  // Safe auto-selection: always keep at least one verified copy per group
  const handleSafeAutoSelect = () => {
    const toSelect: Array<{ path: string; sizeBytes: number }> = [];
    const toDeselect: string[] = [];

    for (const group of filteredGroups) {
      if (group.files.length <= 1) continue;
      // Keep the earliest modified (or protected) copy; select surplus non-protected copies
      const sorted = [...group.files].sort((a, b) => {
        if (a.isProtected !== b.isProtected) return a.isProtected ? -1 : 1;
        return a.modifiedAt - b.modifiedAt;
      });
      const keeper = sorted[0];
      toDeselect.push(keeper.path);
      for (const candidate of sorted.slice(1)) {
        if (!candidate.isProtected) {
          toSelect.push({
            path: candidate.path,
            sizeBytes: candidate.sizeBytes,
          });
        }
      }
    }

    if (toDeselect.length > 0) deselectMultipleFiles(toDeselect);
    if (toSelect.length > 0) selectMultipleFiles(toSelect);
  };

  const handleClearViewSelection = () => {
    const allPaths = filteredGroups.flatMap((g) => g.files.map((f) => f.path));
    deselectMultipleFiles(allPaths);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Duplicate Finder
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Verified byte-for-byte duplicates grouped by file size, partial hash, and full SHA-256 content hash.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={filteredGroups.length === 0}
            onClick={handleSafeAutoSelect}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            Safe Auto-Select (Keep 1 Copy)
          </Button>
          {viewSummary.surplusCount > 0 && (
            <Button
              size="sm"
              className="vd-clean-btn"
              onClick={() =>
                openDeletionModal(
                  viewSummary.surplusFiles.map((f) => f.path),
                  viewSummary.totalRecoverableBytes,
                  "duplicate-finder"
                )
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete All Duplicates ({formatNumber(viewSummary.surplusCount)} ·{" "}
              {formatBytes(viewSummary.totalRecoverableBytes)})
            </Button>
          )}
          {selectedInView.length > 0 && (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={handleClearViewSelection}
              >
                Clear ({selectedInView.length})
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  openDeletionModal(
                    selectedInView.map((i) => i.path),
                    selectedTotalBytes,
                    "duplicate-finder"
                  )
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected ({formatBytes(selectedTotalBytes)})
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Driver & Windows System Protection Notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-bg-secondary/70 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-text-secondary">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#34A853]" />
          <span>
            <strong className="font-medium text-text-primary">
              Windows System &amp; Driver Files Excluded:
            </strong>{" "}
            Hardware drivers (.sys, .inf, .dll, .cat, DriverStore, AMD/NVIDIA/Intel), toolchains, and OS folders are protected. Always preserves 1 original copy per group.
          </span>
        </div>
        {safeOverall.excludedFilesCount > 0 && (
          <Badge variant="outline">
            {formatNumber(safeOverall.excludedFilesCount)} system/driver items filtered
          </Badge>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_FILTERS.map((cat) => (
            <Button
              key={cat.id}
              size="sm"
              variant={categoryFilter === cat.id ? "primary" : "outline"}
              onClick={() => setCategoryFilter(cat.id)}
            >
              {cat.label}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
          <Input
            placeholder="Filter by file name or path..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Safe Duplicate Files (No Drivers/OS)</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatNumber(viewSummary.surplusCount)}{" "}
            <span className="text-xs font-normal text-text-muted">
              ({formatNumber(filteredGroups.length)} groups)
            </span>
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Reclaimable Storage</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatBytes(totalRecoverable)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] text-text-muted">Selected for Removal</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatNumber(selectedInView.length)} ({formatBytes(selectedTotalBytes)})
          </p>
        </Card>
      </div>

      {/* Groups List */}
      {filteredGroups.length === 0 ? (
        <Card className="p-10 text-center">
          <Copy className="mx-auto h-6 w-6 text-text-muted mb-2" />
          <p className="text-sm font-medium text-text-primary">
            {groups.length === 0
              ? "No duplicates detected yet"
              : "No duplicate groups match your filters"}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            {groups.length === 0
              ? "Run a Quick Scan or Deep Scan to detect identical files by content hash."
              : "Try clearing the search query or switching category filters."}
          </p>
          {groups.length === 0 && (
            <Button
              size="sm"
              variant="primary"
              className="mt-4"
              onClick={() => setActivePage("quick-scan")}
            >
              Go to Quick Scan
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredGroups.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-bg-card px-4 py-2.5 text-xs">
              <span className="text-text-secondary tabular-nums">
                Showing {formatNumber(startIdx + 1)}–
                {formatNumber(Math.min(startIdx + PAGE_SIZE, filteredGroups.length))}{" "}
                of {formatNumber(filteredGroups.length)} duplicate groups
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

          {visibleGroups.map((group) => {
            const selectedCountInGroup = group.files.filter(
              (f) => f.path in selectedForDeletion
            ).length;

            return (
              <Card key={group.hash}>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-divider">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle>
                        {group.files[0]?.name || "Duplicate Group"}
                      </CardTitle>
                      <Badge>{group.copyCount} copies</Badge>
                      <Badge variant="outline">{group.category}</Badge>
                    </div>
                    <CardDescription className="mt-1 font-mono text-[11px]">
                      {formatBytes(group.sizeBytes)} each ·{" "}
                      {formatBytes(group.recoverableBytes)} recoverable · SHA-256{" "}
                      {group.hash.slice(0, 12)}…
                    </CardDescription>
                  </div>
                  <span className="text-xs text-text-secondary">
                    {selectedCountInGroup} of {group.files.length} selected
                  </span>
                </CardHeader>

                <CardContent className="p-0 divide-y divide-border-divider">
                  {group.files.map((file) => {
                    const checked = file.path in selectedForDeletion;
                    const wouldLeaveZeroCopies =
                      !checked && selectedCountInGroup >= group.files.length - 1;

                    return (
                      <div
                        key={file.path}
                        className="flex items-center justify-between gap-4 px-5 py-3 text-xs hover:bg-bg-hover/60 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Checkbox
                            checked={checked}
                            disabled={file.isProtected || wouldLeaveZeroCopies}
                            onCheckedChange={() =>
                              toggleFileSelection(file.path, file.sizeBytes)
                            }
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-text-primary truncate">
                                {file.name}
                              </span>
                              {file.isProtected && (
                                <Badge variant="outline">Protected</Badge>
                              )}
                              {wouldLeaveZeroCopies && !file.isProtected && (
                                <Badge variant="outline">Retained copy</Badge>
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-text-muted truncate">
                              {file.path}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0 text-text-secondary">
                          <span className="hidden md:inline">
                            {formatDate(file.modifiedAt)}
                          </span>
                          <span className="font-medium text-text-primary w-20 text-right">
                            {formatBytes(file.sizeBytes)}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void api.revealInExplorer(file.path)}
                            title="Open containing folder"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
          {filteredGroups.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-bg-card px-4 py-2.5 text-xs">
              <span className="text-text-secondary tabular-nums">
                Showing {formatNumber(startIdx + 1)}–
                {formatNumber(Math.min(startIdx + PAGE_SIZE, filteredGroups.length))}{" "}
                of {formatNumber(filteredGroups.length)} duplicate groups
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
        </div>
      )}
    </div>
  );
}
