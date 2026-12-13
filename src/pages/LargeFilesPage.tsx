import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, ChevronLeft, ChevronRight, Eye, FileBarChart2, FolderOpen, Search, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { formatBytes, formatDate, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { FilePreviewModal } from "@/components/modals/FilePreviewModal";

const SIZE_PRESETS = [
  { label: "Above 100 MB", bytes: 100 * 1024 * 1024 },
  { label: "Above 500 MB", bytes: 500 * 1024 * 1024 },
  { label: "Above 1 GB", bytes: 1024 * 1024 * 1024 },
  { label: "Above 5 GB", bytes: 5 * 1024 * 1024 * 1024 },
];

type SortKey = "size" | "modified" | "name";

const PAGE_SIZE = 60;

export function LargeFilesPage() {
  const {
    currentResult,
    selectedForDeletion,
    toggleFileSelection,
    openDeletionModal,
    setActivePage,
  } = useStorageStore();

  const [minBytes, setMinBytes] = useState<number>(100 * 1024 * 1024);
  const [customMb, setCustomMb] = useState<string>("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("size");
  const [sortAsc, setSortAsc] = useState(false);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const allLargeFiles = currentResult?.largeFiles ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allLargeFiles.filter((f) => {
      if (f.sizeBytes < minBytes) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "size") cmp = a.sizeBytes - b.sizeBytes;
      else if (sortBy === "modified") cmp = a.modifiedAt - b.modifiedAt;
      else cmp = a.name.localeCompare(b.name);
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [allLargeFiles, minBytes, search, sortBy, sortAsc]);

  useEffect(() => {
    setPage(1);
  }, [minBytes, search, sortBy, sortAsc, allLargeFiles.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const visibleFiles = useMemo(
    () => filtered.slice(startIdx, startIdx + PAGE_SIZE),
    [filtered, startIdx]
  );

  const selectedInView = filtered.filter((f) => f.path in selectedForDeletion);
  const selectedBytes = selectedInView.reduce((acc, f) => acc + f.sizeBytes, 0);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) setSortAsc(!sortAsc);
    else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Large Files
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Largest files detected during scanning, sorted by size with instant folder access and preview.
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
                "large-files"
              )
            }
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Selected ({formatNumber(selectedInView.length)} ·{" "}
            {formatBytes(selectedBytes)})
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SIZE_PRESETS.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant={
                customMb === "" && minBytes === preset.bytes
                  ? "primary"
                  : "outline"
              }
              onClick={() => {
                setCustomMb("");
                setMinBytes(preset.bytes);
              }}
            >
              {preset.label}
            </Button>
          ))}
          <div className="flex items-center gap-1.5 ml-1">
            <Input
              type="number"
              min={1}
              placeholder="Custom MB"
              value={customMb}
              onChange={(e) => {
                setCustomMb(e.target.value);
                const val = Number(e.target.value);
                if (val > 0) setMinBytes(val * 1024 * 1024);
              }}
              className="h-8 w-28 text-xs"
            />
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
          <Input
            placeholder="Search large files..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <FileBarChart2 className="mx-auto h-6 w-6 text-text-muted mb-2" />
          <p className="text-sm font-medium text-text-primary">
            {allLargeFiles.length === 0
              ? "No large files scanned yet"
              : "No files match this size threshold"}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            {allLargeFiles.length === 0
              ? "Run a Quick Scan or Deep Scan to inspect large files on your drives."
              : "Lower the minimum size threshold or clear your search filter."}
          </p>
          {allLargeFiles.length === 0 && (
            <Button
              size="sm"
              variant="primary"
              className="mt-4"
              onClick={() => setActivePage("deep-scan")}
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
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort("name")}
                      className="inline-flex items-center gap-1 hover:text-text-primary"
                    >
                      Name & Path <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort("modified")}
                      className="inline-flex items-center gap-1 hover:text-text-primary"
                    >
                      Modified <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("size")}
                      className="inline-flex items-center gap-1 hover:text-text-primary"
                    >
                      Size <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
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
                      <td className="px-4 py-3 text-text-secondary">
                        <Badge>{file.extension || file.category}</Badge>
                      </td>
                      <td className="px-4 py-3 text-text-secondary whitespace-nowrap">
                        {formatDate(file.modifiedAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-text-primary whitespace-nowrap">
                        {formatBytes(file.sizeBytes)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPreviewPath(file.path)}
                            title="Preview"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void api.revealInExplorer(file.path)}
                            title="Open folder"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </Button>
                        </div>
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

      <FilePreviewModal
        path={previewPath}
        onClose={() => setPreviewPath(null)}
      />
    </div>
  );
}
