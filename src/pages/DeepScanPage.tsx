import { useEffect, useState } from "react";
import { FolderPlus, HardDrive, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";
import type { CustomScanConfig, FileCategory } from "@/types/storage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CircularScanRing } from "@/components/scan/CircularScanRing";

const ALL_CATEGORIES: Array<{ id: FileCategory; label: string }> = [
  { id: "images", label: "Images" },
  { id: "videos", label: "Videos" },
  { id: "documents", label: "Documents" },
  { id: "audio", label: "Audio" },
  { id: "applications", label: "Applications & Installers" },
  { id: "archives", label: "Archives" },
  { id: "temporary", label: "Temporary Files" },
  { id: "other", label: "Other" },
];

export function DeepScanPage() {
  const {
    drives,
    settings,
    activeScanId,
    requestDeepScanPermission,
    requestCustomScanPermission,
  } = useStorageStore();

  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<FileCategory[]>(
    ALL_CATEGORIES.map((c) => c.id)
  );
  const [minFileSizeMb, setMinFileSizeMb] = useState("0");
  const [largeThresholdMb, setLargeThresholdMb] = useState("100");
  const [oldDays, setOldDays] = useState("90");
  const [exclusions, setExclusions] = useState<string[]>([]);
  const [newExclusion, setNewExclusion] = useState("");
  const [computeDuplicates, setComputeDuplicates] = useState(true);
  const [maxConcurrency, setMaxConcurrency] = useState("4");

  useEffect(() => {
    if (drives.length > 0 && selectedTargets.length === 0) {
      setSelectedTargets(
        drives.filter((d) => d.accessible).map((d) => d.mountPoint)
      );
    }
    setExclusions(settings.excludedFolders);
    setLargeThresholdMb(
      String(Math.round(settings.largeFileThresholdBytes / (1024 * 1024)))
    );
    setOldDays(String(settings.oldFileDaysThreshold));
    setMaxConcurrency(String(settings.maxConcurrency));
  }, [drives, settings]);

  const toggleTarget = (path: string) => {
    setSelectedTargets((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const toggleCategory = (cat: FileCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleAddFolder = async () => {
    const picked = await api.pickFolder();
    if (picked && !selectedTargets.includes(picked)) {
      setSelectedTargets((prev) => [...prev, picked]);
    }
  };

  const handleAddExclusion = async () => {
    const picked = await api.pickFolder();
    if (picked && !exclusions.includes(picked)) {
      setExclusions((prev) => [...prev, picked]);
    }
  };

  const buildConfig = (): CustomScanConfig => ({
    targets: selectedTargets,
    categories: selectedCategories,
    minFileSizeBytes: Math.max(0, Number(minFileSizeMb) || 0) * 1024 * 1024,
    largeFileThresholdBytes:
      Math.max(1, Number(largeThresholdMb) || 100) * 1024 * 1024,
    oldFileDaysThreshold: Math.max(1, Number(oldDays) || 90),
    minDuplicateSizeBytes: settings.minDuplicateSizeBytes,
    exclusions,
    maxConcurrency: Math.min(16, Math.max(1, Number(maxConcurrency) || 4)),
    computeDuplicates,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Deep & Custom Scan
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Thoroughly analyze entire drives or custom folder sets with duplicate content hashing and category filters.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            disabled={Boolean(activeScanId) || selectedTargets.length === 0}
            onClick={() => requestCustomScanPermission(buildConfig())}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Run Custom Scan
          </Button>
          <Button
            variant="primary"
            disabled={Boolean(activeScanId) || selectedTargets.length === 0}
            onClick={() => requestDeepScanPermission(buildConfig())}
          >
            <HardDrive className="h-4 w-4" />
            Start Deep Scan
          </Button>
        </div>
      </div>

      <CircularScanRing compact targets={selectedTargets} />

      {/* Drives & Folders */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Drives & Folders to Scan</CardTitle>
            <CardDescription>
              Protected system paths in your exclusion list are skipped automatically.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => void handleAddFolder()}>
            <FolderPlus className="h-3.5 w-3.5" />
            Add Folder
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {drives.map((drive) => {
              const checked = selectedTargets.includes(drive.mountPoint);
              return (
                <label
                  key={drive.mountPoint}
                  className="flex items-center justify-between rounded-md border border-border bg-bg-secondary p-3 cursor-pointer hover:bg-bg-hover transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Checkbox
                      checked={checked}
                      disabled={!drive.accessible}
                      onCheckedChange={() => toggleTarget(drive.mountPoint)}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-text-primary truncate">
                        {drive.mountPoint} {drive.name ? `(${drive.name})` : ""}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatBytes(drive.usedBytes)} used of{" "}
                        {formatBytes(drive.totalBytes)}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-text-secondary">
                    {drive.accessible ? "Accessible" : "Restricted"}
                  </span>
                </label>
              );
            })}
          </div>

          {/* Custom folders added outside drive roots */}
          {selectedTargets
            .filter((t) => !drives.some((d) => d.mountPoint === t))
            .map((customPath) => (
              <div
                key={customPath}
                className="flex items-center justify-between rounded-md border border-border bg-bg-secondary px-3 py-2 text-xs"
              >
                <span className="font-mono truncate text-text-primary">
                  {customPath}
                </span>
                <button
                  type="button"
                  onClick={() => toggleTarget(customPath)}
                  className="p-1 text-text-muted hover:text-text-primary"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
        </CardContent>
      </Card>

      {/* Categories & Thresholds */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>File Categories</CardTitle>
            <CardDescription>Choose which file categories to include</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5">
            {ALL_CATEGORIES.map((cat) => (
              <label
                key={cat.id}
                className="flex items-center gap-2.5 rounded-md border border-border bg-bg-secondary px-3 py-2 text-xs cursor-pointer hover:bg-bg-hover"
              >
                <Checkbox
                  checked={selectedCategories.includes(cat.id)}
                  onCheckedChange={() => toggleCategory(cat.id)}
                />
                <span className="text-text-primary">{cat.label}</span>
              </label>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Scan Parameters</CardTitle>
            <CardDescription>Thresholds, duplicate hashing, and concurrency</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-text-secondary">
                  Min File Size (MB)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={minFileSizeMb}
                  onChange={(e) => setMinFileSizeMb(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-text-secondary">
                  Large File Threshold (MB)
                </label>
                <Input
                  type="number"
                  min={1}
                  value={largeThresholdMb}
                  onChange={(e) => setLargeThresholdMb(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-text-secondary">
                  Unused Age Threshold (Days)
                </label>
                <Input
                  type="number"
                  min={1}
                  value={oldDays}
                  onChange={(e) => setOldDays(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-text-secondary">
                  Worker Threads (1–16)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={16}
                  value={maxConcurrency}
                  onChange={(e) => setMaxConcurrency(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-border bg-bg-secondary px-3 py-2.5">
              <div>
                <p className="text-xs font-medium text-text-primary">
                  Compute BLAKE3 Duplicate Hashes
                </p>
                <p className="text-[11px] text-text-muted">
                  Groups identical-size files, runs partial hash, then full content hash
                </p>
              </div>
              <Switch
                checked={computeDuplicates}
                onCheckedChange={setComputeDuplicates}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Exclusions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Excluded Folders</CardTitle>
            <CardDescription>
              Directories ignored during traversal
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => void handleAddExclusion()}>
            <Plus className="h-3.5 w-3.5" />
            Browse Folder
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input
              placeholder="Add folder path to exclude (e.g. C:\Projects\node_modules)"
              value={newExclusion}
              onChange={(e) => setNewExclusion(e.target.value)}
            />
            <Button
              variant="secondary"
              onClick={() => {
                const trimmed = newExclusion.trim();
                if (trimmed && !exclusions.includes(trimmed)) {
                  setExclusions((prev) => [...prev, trimmed]);
                  setNewExclusion("");
                }
              }}
            >
              Add
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            {exclusions.map((ex) => (
              <span
                key={ex}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg-secondary px-2.5 py-1 font-mono text-[11px] text-text-secondary"
              >
                {ex}
                <button
                  type="button"
                  onClick={() =>
                    setExclusions((prev) => prev.filter((p) => p !== ex))
                  }
                  className="text-text-muted hover:text-text-primary"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
