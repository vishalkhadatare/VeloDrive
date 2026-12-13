import { CheckCircle2, X } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatNumber } from "@/lib/utils";

export function DeletionResultBanner() {
  const { lastDeletionResult, clearLastDeletionResult } = useStorageStore();
  if (!lastDeletionResult) return null;

  const failedItems = lastDeletionResult.results.filter((r) => !r.success);

  return (
    <div className="rounded-lg border border-border bg-bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-text-primary" />
          <div className="space-y-1 text-xs">
            <p className="font-medium text-text-primary">
              Cleanup Complete — {formatNumber(lastDeletionResult.succeededCount)}{" "}
              of {formatNumber(lastDeletionResult.totalRequested)} item(s){" "}
              {lastDeletionResult.permanent
                ? "permanently deleted"
                : "moved to Recycle Bin"}
              . Reclaimed {formatBytes(lastDeletionResult.reclaimedBytes)}.
            </p>
            {lastDeletionResult.failedCount > 0 && (
              <div className="mt-2 space-y-1 text-text-secondary">
                <p className="font-medium text-text-primary">
                  {lastDeletionResult.failedCount} item(s) could not be removed:
                </p>
                <ul className="max-h-24 overflow-y-auto space-y-0.5 font-mono text-[11px] text-text-muted">
                  {failedItems.map((item) => (
                    <li key={item.path}>
                      {item.path} — {item.error || "Unknown error"}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={clearLastDeletionResult}
          className="rounded-md p-1 text-text-secondary hover:bg-bg-hover hover:text-text-primary"
          aria-label="Dismiss result"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
