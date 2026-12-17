import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useStorageStore } from "@/store/useStorageStore";
import { api } from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";

interface FilePreviewModalProps {
  path: string | null;
  onClose: () => void;
}

export function FilePreviewModal({ path, onClose }: FilePreviewModalProps) {
  const { navigateToFileLocation } = useStorageStore();
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<{
    kind: "text" | "binary" | "image" | "unavailable";
    content: string;
    sizeBytes: number;
  } | null>(null);

  useEffect(() => {
    if (!path) {
      setPreview(null);
      return;
    }
    setLoading(true);
    api
      .getFilePreview(path)
      .then((res) => setPreview(res))
      .catch((err) =>
        setPreview({
          kind: "unavailable",
          content: String(err),
          sizeBytes: 0,
        })
      )
      .finally(() => setLoading(false));
  }, [path]);

  const fileName = path ? path.split(/[/\\]/).pop() || path : "";

  return (
    <Modal
      open={Boolean(path)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={fileName || "File Preview"}
      description={path || undefined}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {loading ? (
          <div className="rounded-md border border-border bg-bg-secondary p-6 text-center text-xs text-text-secondary">
            Loading preview...
          </div>
        ) : preview ? (
          <>
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Size: {formatBytes(preview.sizeBytes)}</span>
              <span className="uppercase tracking-wider text-[11px] text-text-muted">
                {preview.kind}
              </span>
            </div>
            {preview.kind === "text" ? (
              <pre className="max-h-80 overflow-auto rounded-md border border-border bg-bg-secondary p-4 font-mono text-xs text-text-primary whitespace-pre-wrap break-all">
                {preview.content || "(Empty file)"}
              </pre>
            ) : (
              <div className="rounded-md border border-border bg-bg-secondary p-5 text-xs text-text-secondary">
                {preview.content}
              </div>
            )}
          </>
        ) : null}

        <div className="flex justify-end gap-2 pt-2 border-t border-border-divider">
          {path && (
            <Button
              variant="outline"
              onClick={() => {
                onClose();
                navigateToFileLocation(path);
              }}
            >
              <FolderOpen className="h-4 w-4" />
              Open Location
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
