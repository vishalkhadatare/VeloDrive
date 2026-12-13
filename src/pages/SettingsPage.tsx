import { useEffect, useState } from "react";
import { FolderPlus, Info, Shield, ShieldCheck } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import type { AppSettings, ThemeMode } from "@/types/storage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export function SettingsPage() {
  const {
    settings,
    saveSettings,
    setOnboardingOpen,
    setAboutOpen,
    setActivePage,
  } = useStorageStore();

  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async () => {
    await saveSettings(draft);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2000);
  };

  const addLocation = async () => {
    const picked = await api.pickFolder();
    if (picked && !draft.defaultScanLocations.includes(picked)) {
      setDraft({
        ...draft,
        defaultScanLocations: [...draft.defaultScanLocations, picked],
      });
    }
  };

  const addExclusion = async () => {
    const picked = await api.pickFolder();
    if (picked && !draft.excludedFolders.includes(picked)) {
      setDraft({
        ...draft,
        excludedFolders: [...draft.excludedFolders, picked],
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Settings
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Configure theme, scan defaults, concurrency, duplicate thresholds, and safety confirmations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {savedFeedback && (
            <span className="text-xs text-text-secondary">Saved</span>
          )}
          <Button variant="primary" onClick={() => void handleSave()}>
            Save Preferences
          </Button>
        </div>
      </div>

      {/* Theme */}
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Strict neutral monochrome theme inspired by ChatGPT.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {(["dark", "light", "system"] as ThemeMode[]).map((mode) => (
            <Button
              key={mode}
              size="sm"
              variant={draft.theme === mode ? "primary" : "outline"}
              onClick={() => setDraft({ ...draft, theme: mode })}
              className="capitalize"
            >
              {mode} Mode
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Default Locations & Exclusions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Default Scan Locations</CardTitle>
              <CardDescription>Used for Quick Scan</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => void addLocation()}>
              <FolderPlus className="h-3.5 w-3.5" />
              Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {draft.defaultScanLocations.length === 0 ? (
              <p className="text-xs text-text-muted">
                Uses system user directories (Downloads, Documents, Desktop, Temp) by default.
              </p>
            ) : (
              draft.defaultScanLocations.map((loc) => (
                <div
                  key={loc}
                  className="flex items-center justify-between rounded-md border border-border bg-bg-secondary px-3 py-2 text-xs"
                >
                  <span className="font-mono truncate text-text-primary">{loc}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        defaultScanLocations: draft.defaultScanLocations.filter(
                          (p) => p !== loc
                        ),
                      })
                    }
                    className="text-text-muted hover:text-text-primary ml-2"
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Excluded Folders</CardTitle>
              <CardDescription>Always skipped during scans</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => void addExclusion()}>
              <FolderPlus className="h-3.5 w-3.5" />
              Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 max-h-52 overflow-y-auto">
            {draft.excludedFolders.map((ex) => (
              <div
                key={ex}
                className="flex items-center justify-between rounded-md border border-border bg-bg-secondary px-3 py-2 text-xs"
              >
                <span className="font-mono truncate text-text-primary">{ex}</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      excludedFolders: draft.excludedFolders.filter(
                        (p) => p !== ex
                      ),
                    })
                  }
                  className="text-text-muted hover:text-text-primary ml-2"
                >
                  ×
                </button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Engine & Detection Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Scanner & Thresholds</CardTitle>
          <CardDescription>
            Tune parallel traversal, duplicate size minimums, and threshold defaults.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label className="text-[11px] text-text-secondary">
              Max Scan Concurrency (1–16)
            </label>
            <Input
              type="number"
              min={1}
              max={16}
              value={draft.maxConcurrency}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxConcurrency: Math.min(16, Math.max(1, Number(e.target.value) || 4)),
                })
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-secondary">
              Min Duplicate Size (Bytes)
            </label>
            <Input
              type="number"
              min={1}
              value={draft.minDuplicateSizeBytes}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  minDuplicateSizeBytes: Math.max(1, Number(e.target.value) || 1024),
                })
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-secondary">
              Large File Threshold (MB)
            </label>
            <Input
              type="number"
              min={1}
              value={Math.round(draft.largeFileThresholdBytes / (1024 * 1024))}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  largeFileThresholdBytes:
                    Math.max(1, Number(e.target.value) || 100) * 1024 * 1024,
                })
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-text-secondary">
              Old File Age (Days)
            </label>
            <Input
              type="number"
              min={1}
              value={draft.oldFileDaysThreshold}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  oldFileDaysThreshold: Math.max(1, Number(e.target.value) || 90),
                })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Cleanup & Safety Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Safety & Confirmations</CardTitle>
          <CardDescription>
            Control deletion safeguards and Windows permission setup.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-md border border-border bg-bg-secondary px-4 py-3">
            <div>
              <p className="text-xs font-medium text-text-primary">
                Confirm before moving files to Recycle Bin
              </p>
              <p className="text-[11px] text-text-muted">
                Shows full file paths and total reclaimable bytes prior to cleanup
              </p>
            </div>
            <Switch
              checked={draft.confirmBeforeRecycle}
              onCheckedChange={(v) =>
                setDraft({ ...draft, confirmBeforeRecycle: v })
              }
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border bg-bg-secondary px-4 py-3">
            <div>
              <p className="text-xs font-medium text-text-primary">
                Require double confirmation for permanent deletion
              </p>
              <p className="text-[11px] text-text-muted">
                Requires typing DELETE to confirm permanent removal bypassing Recycle Bin
              </p>
            </div>
            <Switch
              checked={draft.doubleConfirmPermanent}
              onCheckedChange={(v) =>
                setDraft({ ...draft, doubleConfirmPermanent: v })
              }
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOnboardingOpen(true)}
            >
              <Shield className="h-3.5 w-3.5" />
              Storage Permissions Wizard
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActivePage("scan-history")}
            >
              View Scan & Cleanup History
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAboutOpen(true)}
            >
              <Info className="h-3.5 w-3.5" />
              About StorageX
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Privacy Info */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-text-primary" />
            <CardTitle>Local-First Privacy Guarantee</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="text-xs text-text-secondary leading-relaxed">
          StorageX performs all filesystem traversal, BLAKE3 cryptographic hashing,
          SQLite indexing, and Recycle Bin operations locally on your Windows PC.
          No personal files, paths, or diagnostics are transmitted to external servers.
        </CardContent>
      </Card>
    </div>
  );
}
