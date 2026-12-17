import { useEffect, useState } from "react";
import { ArrowUp, Folder, HardDrive } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/tauri";
import type { DriveInfo, FolderTreeNode } from "@/types/storage";

let activeResolver: ((value: string | null) => void) | null = null;
let openTrigger: (() => void) | null = null;

export function openServerFolderPicker(): Promise<string | null> {
  if (!openTrigger) {
    const manual = typeof window !== "undefined" ? window.prompt("Enter folder path to scan:") : null;
    return Promise.resolve(manual ? manual.trim() : null);
  }
  return new Promise((resolve) => {
    activeResolver = resolve;
    openTrigger?.();
  });
}

export function FolderPickerModal() {
  const [open, setOpen] = useState(false);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderTreeNode[]>([]);
  const [manualPath, setManualPath] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDirectory = async (dirPath: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.getFolderContents(dirPath);
      setCurrentPath(res.currentPath);
      setParentPath(res.parentPath);
      setFolders(res.folders);
      setManualPath(res.currentPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to read directory");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    openTrigger = () => {
      setOpen(true);
      setErrorMsg(null);
      void api.getDrives().then((list) => {
        setDrives(list);
        const first = list.find((d) => d.accessible);
        if (first) {
          void loadDirectory(first.mountPoint);
        }
      });
    };
    return () => {
      openTrigger = null;
    };
  }, []);

  const closeWith = (val: string | null) => {
    setOpen(false);
    const res = activeResolver;
    activeResolver = null;
    res?.(val);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) closeWith(null);
      }}
      title="Select Folder on Server"
      description="Browse accessible local drives or enter a directory path"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {drives
            .filter((d) => d.accessible)
            .map((d) => (
              <Button
                key={d.mountPoint}
                type="button"
                size="sm"
                variant={currentPath.startsWith(d.mountPoint) ? "primary" : "outline"}
                onClick={() => void loadDirectory(d.mountPoint)}
              >
                <HardDrive className="h-3.5 w-3.5" />
                {d.mountPoint}
              </Button>
            ))}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!parentPath || loading}
            onClick={() => parentPath && void loadDirectory(parentPath)}
          >
            <ArrowUp className="h-3.5 w-3.5" />
            Up
          </Button>
          <Input
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && manualPath.trim()) {
                void loadDirectory(manualPath.trim());
              }
            }}
            placeholder="D:\\Projects or C:\\Users\\..."
            className="font-mono text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!manualPath.trim() || loading}
            onClick={() => void loadDirectory(manualPath.trim())}
          >
            Open
          </Button>
        </div>

        {errorMsg && (
          <p className="rounded-md border border-border bg-bg-secondary px-3 py-2 text-xs text-text-secondary">
            {errorMsg}
          </p>
        )}

        <div className="max-h-60 overflow-y-auto rounded-lg border border-border bg-bg-secondary divide-y divide-border-divider">
          {folders.length === 0 ? (
            <p className="p-4 text-center text-xs text-text-muted">
              {loading ? "Loading subdirectories..." : "No subdirectories inside this folder."}
            </p>
          ) : (
            folders.map((folder) => (
              <button
                key={folder.path}
                type="button"
                onClick={() => void loadDirectory(folder.path)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-bg-hover transition-colors"
              >
                <Folder className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                <span className="truncate font-medium text-text-primary">{folder.name}</span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-divider">
          <Button type="button" variant="outline" onClick={() => closeWith(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!manualPath.trim()}
            onClick={() => closeWith(manualPath.trim())}
          >
            Select Folder
          </Button>
        </div>
      </div>
    </Modal>
  );
}
