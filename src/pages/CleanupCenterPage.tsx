import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, Copy, FileBarChart2, FileX2, RefreshCw, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";

type CategoryTab = "duplicates" | "large" | "old" | "temp" | "recycle";

const PAGE_SIZE = 60;

export function CleanupCenterPage() {
  const {
    currentResult,
    tempCandidates,
    recycleBinStats,
    selectedForDeletion,
    toggleFileSelection,
    selectMultipleFiles,
    deselectMultipleFiles,
    clearSelection,
    openDeletionModal,
    emptyRecycleBinNow,
    refreshTempCandidates,
    refreshRecycleBin,
    deleting,
  } = useStorageStore();

  const [activeTab, setActiveTab] = useState<CategoryTab>("temp");
  const [confirmEmptyBin, setConfirmEmptyBin] = useState(false);
  const [page, setPage] = useState(1);

  // Compute safe surplus duplicates (keeping 1 copy per group)
  const surplusDuplicates = useMemo(() => {
    const groups = currentResult?.duplicateGroups ?? [];
    const items: Array<{ path: string; name: string; sizeBytes: number; isProtected: boolean }> = [];
    for (const g of groups) {
      if (g.files.length <= 1) continue;
      const sorted = [...g.files].sort((a, b) => a.modifiedAt - b.modifiedAt);
      for (const f of sorted.slice(1)) {
        items.push({
          path: f.path,
          name: f.name,
          sizeBytes: f.sizeBytes,
          isProtected: f.isProtected,
        });
      }
    }
    return items;
  }, [currentResult]);

  const largeFiles = currentResult?.largeFiles ?? [];
  const oldFiles = (currentResult?.oldFiles ?? []).filter((f) => !f.isProtected);
  const effectiveTemps =
    currentResult && currentResult.tempCandidates.length > 0
      ? currentResult.tempCandidates
      : tempCandidates;

  const selectedEntries = Object.entries(selectedForDeletion);
  const totalSelectedBytes = selectedEntries.reduce((acc, [, s]) => acc + s, 0);

  const dupSelected = surplusDuplicates.filter((f) => f.path in selectedForDeletion);
  const largeSelected = largeFiles.filter((f) => f.path in selectedForDeletion);
  const oldSelected = oldFiles.filter((f) => f.path in selectedForDeletion);
  const tempSelected = effectiveTemps.filter((t) => t.path in selectedForDeletion);

  const summaryCards = [
    {
      id: "duplicates" as CategoryTab,
      title: "Duplicate Files",
      icon: Copy,
      count: surplusDuplicates.length,
      totalBytes: surplusDuplicates.reduce((a, b) => a + b.sizeBytes, 0),
      selectedCount: dupSelected.length,
      selectedBytes: dupSelected.reduce((a, b) => a + b.sizeBytes, 0),
    },
    {
      id: "large" as CategoryTab,
      title: "Large Files",
      icon: FileBarChart2,
      count: largeFiles.length,
      totalBytes: largeFiles.reduce((a, b) => a + b.sizeBytes, 0),
      selectedCount: largeSelected.length,
      selectedBytes: largeSelected.reduce((a, b) => a + b.sizeBytes, 0),
    },
    {
      id: "old" as CategoryTab,
      title: "Potentially Unused",
      icon: Clock,
      count: oldFiles.length,
      totalBytes: oldFiles.reduce((a, b) => a + b.sizeBytes, 0),
      selectedCount: oldSelected.length,
      selectedBytes: oldSelected.reduce((a, b) => a + b.sizeBytes, 0),
    },
    {
      id: "temp" as CategoryTab,
      title: "Temporary Files",
      icon: FileX2,
      count: effectiveTemps.length,
      totalBytes: effectiveTemps.reduce((a, b) => a + b.sizeBytes, 0),
      selectedCount: tempSelected.length,
      selectedBytes: tempSelected.reduce((a, b) => a + b.sizeBytes, 0),
    },
    {
      id: "recycle" as CategoryTab,
      title: "Recycle Bin",
      icon: Trash2,
      count: recycleBinStats.itemCount,
      totalBytes: recycleBinStats.totalBytes,
      selectedCount: recycleBinStats.itemCount,
      selectedBytes: recycleBinStats.totalBytes,
    },
  ];

  const activeItems: Array<{
    path: string;
    name: string;
    subtitle: string;
    sizeBytes: number;
    disabled?: boolean;
  }> = useMemo(() => {
    if (activeTab === "duplicates") {
      return surplusDuplicates.map((d) => ({
        path: d.path,
        name: d.name,
        subtitle: d.path,
        sizeBytes: d.sizeBytes,
        disabled: d.isProtected,
      }));
    }
    if (activeTab === "large") {
      return largeFiles.map((f) => ({
        path: f.path,
        name: f.name,
        subtitle: f.path,
        sizeBytes: f.sizeBytes,
        disabled: f.isProtected,
      }));
    }
    if (activeTab === "old") {
      return oldFiles.map((f) => ({
        path: f.path,
        name: f.name,
        subtitle: f.path,
        sizeBytes: f.sizeBytes,
      }));
    }
    if (activeTab === "temp") {
      return effectiveTemps.map((t) => ({
        path: t.path,
        name: t.name,
        subtitle: `${t.sourceLabel} · ${t.path}`,
        sizeBytes: t.sizeBytes,
      }));
    }
    return [];
  }, [activeTab, surplusDuplicates, largeFiles, oldFiles, effectiveTemps]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, activeItems.length]);

  const totalPages = Math.max(1, Math.ceil(activeItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const visibleItems = useMemo(
    () => activeItems.slice(startIdx, startIdx + PAGE_SIZE),
    [activeItems, startIdx]
  );

  const handleSelectAllTab = () => {
    selectMultipleFiles(
      activeItems
        .filter((i) => !i.disabled)
        .map((i) => ({ path: i.path, sizeBytes: i.sizeBytes }))
    );
  };

  const handleDeselectAllTab = () => {
    deselectMultipleFiles(activeItems.map((i) => i.path));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Cleanup Center
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Review candidates across every category and confirm before moving files to the Recycle Bin.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedEntries.length > 0 && (
            <>
              <Button size="sm" variant="ghost" onClick={clearSelection}>
                Clear All ({selectedEntries.length})
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  openDeletionModal(
                    selectedEntries.map(([p]) => p),
                    totalSelectedBytes,
                    "cleanup-center"
                  )
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Review & Clean ({formatBytes(totalSelectedBytes)})
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Category summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          const active = activeTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveTab(card.id)}
              className={`rounded-lg border p-4 text-left transition-colors ${
                active
                  ? "border-text-primary bg-bg-hover"
                  : "border-border bg-bg-card hover:bg-bg-hover"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-primary">
                  {card.title}
                </span>
                <Icon className="h-4 w-4 text-text-secondary" />
              </div>
              <p className="mt-2 text-lg font-semibold text-text-primary">
                {formatBytes(card.totalBytes)}
              </p>
              <div className="mt-1 flex items-center justify-between text-[11px] text-text-muted">
                <span>{formatNumber(card.count)} items</span>
                {card.id !== "recycle" && card.selectedCount > 0 && (
                  <span className="text-text-primary font-medium">
                    {card.selectedCount} selected
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Category details */}
      {activeTab === "recycle" ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Windows Recycle Bin</CardTitle>
              <CardDescription>
                Items currently resting in your system Recycle Bin.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void refreshRecycleBin()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 max-w-md">
              <div className="rounded-md border border-border bg-bg-secondary p-3">
                <p className="text-[11px] text-text-muted">Items in Bin</p>
                <p className="mt-1 text-lg font-semibold text-text-primary">
                  {formatNumber(recycleBinStats.itemCount)}
                </p>
              </div>
              <div className="rounded-md border border-border bg-bg-secondary p-3">
                <p className="text-[11px] text-text-muted">Recoverable Space</p>
                <p className="mt-1 text-lg font-semibold text-text-primary">
                  {formatBytes(recycleBinStats.totalBytes)}
                </p>
              </div>
            </div>

            {!confirmEmptyBin ? (
              <Button
                variant="primary"
                disabled={recycleBinStats.itemCount === 0 || deleting}
                onClick={() => setConfirmEmptyBin(true)}
              >
                <Trash2 className="h-4 w-4" />
                Empty Windows Recycle Bin
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-bg-secondary p-3 text-xs">
                <span className="text-text-primary font-medium">
                  Permanently empty {formatNumber(recycleBinStats.itemCount)} items (
                  {formatBytes(recycleBinStats.totalBytes)})?
                </span>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={deleting}
                  onClick={() => {
                    void emptyRecycleBinNow().then(() => setConfirmEmptyBin(false));
                  }}
                >
                  {deleting ? "Emptying..." : "Confirm Empty"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmEmptyBin(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
            {activeItems.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-divider px-4 py-2.5 text-xs">
                <span className="text-text-secondary tabular-nums">
                  Showing {formatNumber(startIdx + 1)}–
                  {formatNumber(Math.min(startIdx + PAGE_SIZE, activeItems.length))} of{" "}
                  {formatNumber(activeItems.length)} items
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
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border-divider pb-3">
            <div>
              <CardTitle>
                {summaryCards.find((c) => c.id === activeTab)?.title}
              </CardTitle>
              <CardDescription>
                {formatNumber(activeItems.length)} candidate(s) available for review
              </CardDescription>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === "temp" && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void refreshTempCandidates()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Temp
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={activeItems.length === 0}
                onClick={handleSelectAllTab}
              >
                Select All
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={activeItems.length === 0}
                onClick={handleDeselectAllTab}
              >
                Deselect
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {activeItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-text-muted">
                No candidates found in this category.
              </div>
            ) : (
              <div className="max-h-[460px] overflow-y-auto divide-y divide-border-divider">
                {visibleItems.map((item) => {
                  const checked = item.path in selectedForDeletion;
                  return (
                    <div
                      key={item.path}
                      className="flex items-center justify-between gap-4 px-5 py-3 text-xs hover:bg-bg-hover/60"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Checkbox
                          checked={checked}
                          disabled={item.disabled}
                          onCheckedChange={() =>
                            toggleFileSelection(item.path, item.sizeBytes)
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-text-primary truncate">
                              {item.name}
                            </span>
                            {item.disabled && (
                              <Badge variant="outline">Protected</Badge>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-text-muted truncate">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="font-medium text-text-primary shrink-0">
                        {formatBytes(item.sizeBytes)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {activeItems.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-divider px-4 py-2.5 text-xs">
                <span className="text-text-secondary tabular-nums">
                  Showing {formatNumber(startIdx + 1)}–
                  {formatNumber(Math.min(startIdx + PAGE_SIZE, activeItems.length))} of{" "}
                  {formatNumber(activeItems.length)} items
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
          </CardContent>
        </Card>
      )}
    </div>
  );
}
