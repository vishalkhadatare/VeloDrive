import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatNumber } from "@/lib/utils";

export function DeletionModal() {
  const {
    deletionModal,
    closeDeletionModal,
    confirmDeletion,
    deleting,
    settings,
  } = useStorageStore();

  const [permanent, setPermanent] = useState(false);
  const [permanentStepTwo, setPermanentStepTwo] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (deletionModal.open) {
      setPermanent(deletionModal.permanent);
      setPermanentStepTwo(false);
      setConfirmPhrase("");
      setErrorMsg(null);
    }
  }, [deletionModal.open, deletionModal.permanent]);

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (permanent && settings.doubleConfirmPermanent && !permanentStepTwo) {
      setPermanentStepTwo(true);
      return;
    }
    if (permanent && settings.doubleConfirmPermanent && confirmPhrase.trim() !== "DELETE") {
      setErrorMsg("Type DELETE in uppercase to confirm permanent removal.");
      return;
    }

    try {
      await confirmDeletion({
        paths: deletionModal.paths,
        permanent,
        source: deletionModal.source,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal
      open={deletionModal.open}
      onOpenChange={(open) => {
        if (!open && !deleting) closeDeletionModal();
      }}
      title="Confirm File Removal"
      description={
        permanent
          ? "Permanent deletion bypasses the Windows Recycle Bin and cannot be undone."
          : "Selected files will be moved safely to the Windows Recycle Bin."
      }
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-md border border-border bg-bg-secondary p-3">
            <p className="text-[11px] text-text-muted">Files Selected</p>
            <p className="mt-0.5 text-lg font-semibold text-text-primary">
              {formatNumber(deletionModal.paths.length)}
            </p>
          </div>
          <div className="rounded-md border border-border bg-bg-secondary p-3">
            <p className="text-[11px] text-text-muted">Total Size</p>
            <p className="mt-0.5 text-lg font-semibold text-text-primary">
              {formatBytes(deletionModal.totalBytes)}
            </p>
          </div>
        </div>

        {/* Exact filenames and full paths */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-text-secondary">
            Files to be {permanent ? "permanently deleted" : "moved to Recycle Bin"}
          </p>
          <div className="max-h-56 overflow-y-auto rounded-md border border-border bg-bg-secondary divide-y divide-border-divider">
            {deletionModal.paths.map((fullPath) => {
              const name = fullPath.split(/[/\\]/).pop() || fullPath;
              return (
                <div key={fullPath} className="px-3 py-2 text-xs">
                  <p className="font-medium text-text-primary truncate">{name}</p>
                  <p className="font-mono text-[11px] text-text-muted truncate">
                    {fullPath}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recycle Bin vs Permanent option */}
        <div className="rounded-md border border-border bg-bg-secondary p-3 space-y-3">
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="permanent-delete-toggle"
              checked={permanent}
              onCheckedChange={(checked) => {
                setPermanent(Boolean(checked));
                setPermanentStepTwo(false);
                setConfirmPhrase("");
                setErrorMsg(null);
              }}
            />
            <label
              htmlFor="permanent-delete-toggle"
              className="text-xs leading-relaxed text-text-secondary cursor-pointer"
            >
              <span className="font-medium text-text-primary">
                Permanent deletion (advanced)
              </span>{" "}
              — Skip Windows Recycle Bin. Files cannot be recovered once removed.
            </label>
          </div>

          {permanent && permanentStepTwo && (
            <div className="border-t border-border-divider pt-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-medium text-text-primary">
                <AlertTriangle className="h-4 w-4" />
                <span>
                  Additional Confirmation Required: Type DELETE to permanently remove{" "}
                  {formatNumber(deletionModal.paths.length)} file(s).
                </span>
              </div>
              <Input
                value={confirmPhrase}
                onChange={(e) => setConfirmPhrase(e.target.value)}
                placeholder="Type DELETE"
                className="font-mono"
              />
            </div>
          )}
        </div>

        {errorMsg && (
          <p className="rounded-md border border-border bg-bg-secondary px-3 py-2 text-xs text-text-primary">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-divider">
          <Button
            variant="outline"
            onClick={closeDeletionModal}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleConfirm()}
            disabled={deleting || deletionModal.paths.length === 0}
          >
            {deleting ? (
              "Processing..."
            ) : permanent ? (
              permanentStepTwo || !settings.doubleConfirmPermanent ? (
                <>
                  <Trash2 className="h-4 w-4" />
                  Permanently Delete
                </>
              ) : (
                "Continue to Final Confirmation"
              )
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Move to Recycle Bin
              </>
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
