import { BarChart3, Pause, Play, Sparkles, Square, Zap } from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { formatBytes, formatNumber } from "@/lib/utils";
import { pauseScanNow, resumeScanNow, stopScanNow } from "@/lib/scanActions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface CircularScanRingProps {
  targets?: string[];
  compact?: boolean;
}

const TICK_COUNT = 48;
const TICKS = Array.from({ length: TICK_COUNT }, (_, i) => i);

export function CircularScanRing({ targets, compact = false }: CircularScanRingProps) {
  const {
    activeScanId,
    scanProgress,
    snapshotResult,
    drives,
    requestQuickScanPermission,
    setActivePage,
  } = useStorageStore();

  const isScanning =
    Boolean(activeScanId) &&
    scanProgress != null &&
    (scanProgress.status === "running" || scanProgress.status === "paused");

  const isPaused = scanProgress?.status === "paused";
  const shellClass = "aurora-shell-scanning";
  const haloClass = "vd-halo-scanning";

  const percent = isScanning
    ? Math.max(0, Math.min(99, Math.round(scanProgress?.progressPercent ?? 0)))
    : 0;

  // Razor-sharp 10px progress gauge with subtle inner radial ticks
  const size = compact ? 196 : 216;
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (percent / 100) * circumference;
  const gradId = compact ? "vd-ring-compact" : "vd-ring-full";
  const glowId = compact ? "vd-glow-compact" : "vd-glow-full";

  const activeFileName =
    scanProgress?.currentFile ||
    scanProgress?.currentFolder.split(/[/\\]/).filter(Boolean).pop() ||
    "Scanning...";

  const activePathDisplay =
    scanProgress?.currentFolder ||
    scanProgress?.currentFile ||
    "Inspecting local volumes...";

  return (
    <div className={`${shellClass} rounded-3xl p-[1px] transition-all duration-500`}>
      <Card className="rounded-[23px] border-0 bg-bg-card px-6 py-6 sm:px-8">
        <div className="flex flex-col items-center justify-center text-center space-y-4">
          {/* Precision 10px Multi-Color Shifting SVG Ring + Ambient Halo */}
          <div className="relative flex items-center justify-center">
            <div
              className={`${haloClass} pointer-events-none absolute -inset-6 rounded-full transition-opacity duration-500`}
            />
            <div className="relative rounded-full border border-border bg-bg-secondary/30 p-3">
              <div
                className="relative flex items-center justify-center shrink-0"
                style={{ width: size, height: size }}
              >
                <svg
                  width={size}
                  height={size}
                  viewBox={`0 0 ${size} ${size}`}
                  className="overflow-visible"
                >
                  <defs>
                    <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
                      <feGaussianBlur stdDeviation="2.6" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                    <linearGradient
                      id={gradId}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor="#4285F4" />
                      <stop offset="33%" stopColor="#EA4335" />
                      <stop offset="66%" stopColor="#FBBC05" />
                      <stop offset="100%" stopColor="#34A853" />
                      <animateTransform
                        attributeName="gradientTransform"
                        type="rotate"
                        from="0 0.5 0.5"
                        to="360 0.5 0.5"
                        dur="8s"
                        repeatCount="indefinite"
                      />
                    </linearGradient>
                  </defs>

                  {/* Subtle inner radial tick marks around track */}
                  <g opacity="0.45">
                    {TICKS.map((tick) => {
                      const angle = (tick / TICK_COUNT) * Math.PI * 2;
                      const outerR = radius - strokeWidth / 2 - 5;
                      const innerR = outerR - (tick % 4 === 0 ? 5 : 2.5);
                      return (
                        <line
                          key={tick}
                          x1={center + Math.cos(angle) * innerR}
                          y1={center + Math.sin(angle) * innerR}
                          x2={center + Math.cos(angle) * outerR}
                          y2={center + Math.sin(angle) * outerR}
                          stroke="var(--text-muted)"
                          strokeWidth={tick % 4 === 0 ? 1.25 : 0.75}
                          strokeLinecap="round"
                        />
                      );
                    })}
                  </g>

                  {/* Base Track */}
                  <circle
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke="var(--border-color)"
                    strokeWidth={strokeWidth}
                  />

                  {/* Subtle Ready 4-Color Idle Track Accent */}
                  {!isScanning && (
                    <circle
                      cx={center}
                      cy={center}
                      r={radius}
                      fill="none"
                      stroke={`url(#${gradId})`}
                      strokeWidth={strokeWidth}
                      strokeOpacity={0.32}
                      strokeLinecap="round"
                      strokeDasharray={`${circumference * 0.72} ${circumference * 0.28}`}
                      transform={`rotate(-135 ${center} ${center})`}
                    />
                  )}

                  {/* Active 4-Color Progress Ring */}
                  <circle
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke={`url(#${gradId})`}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    transform={`rotate(-90 ${center} ${center})`}
                    filter={percent > 0 ? `url(#${glowId})` : undefined}
                    className="transition-[stroke-dashoffset] duration-150 ease-out"
                  />
                </svg>

                {/* Inside-circle readout: shows percentage only during active scan; always idle Ready otherwise */}
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-7">
                  {isScanning ? (
                    <>
                      <span className="text-[44px] leading-none font-semibold tracking-tight tabular-nums text-text-primary">
                        {percent}%
                      </span>
                      <span className="mt-2 text-[11px] font-medium text-text-secondary">
                        {isPaused ? "Paused" : scanProgress?.phase || "Scanning"}
                      </span>
                      <span
                        title={activeFileName}
                        className="mt-2 max-w-[144px] truncate rounded-full border border-border bg-bg-secondary px-2.5 py-0.5 font-mono text-[10px] text-text-muted"
                      >
                        {activeFileName}
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-bg-secondary/90 shadow-sm">
                        <Sparkles className="h-4 w-4 text-[#4285F4]" />
                      </div>
                      <span className="text-xl font-semibold tracking-tight text-text-primary">
                        Ready
                      </span>
                      <span className="mt-0.5 text-[11px] font-medium text-text-muted">
                        {drives.length > 0
                          ? `${drives.length} ${drives.length === 1 ? "Drive" : "Drives"} · ${drives
                              .map((d) => d.mountPoint.replace("\\", ""))
                              .join(", ")}`
                          : "Detecting Drives..."}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Telemetry OR Focal Recoverable Summary + Filter Chips */}
          {isScanning && scanProgress ? (
            <div className="w-full max-w-2xl space-y-3.5">
              <div className="mx-auto max-w-lg">
                <div
                  title={activePathDisplay}
                  className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-bg-secondary/85 px-4 py-1.5 font-mono text-[11px] text-text-secondary"
                >
                  <span className="truncate">{activePathDisplay}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-bg-secondary/70 px-3.5 py-2.5 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-text-muted">
                    Files Scanned
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                    {formatNumber(scanProgress.filesScanned)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-bg-secondary/70 px-3.5 py-2.5 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-text-muted">
                    Folders
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                    {formatNumber(scanProgress.foldersScanned)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-bg-secondary/70 px-3.5 py-2.5 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-text-muted">
                    Analyzed
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                    {formatBytes(scanProgress.bytesAnalyzed)}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-bg-secondary/70 px-3.5 py-2.5 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-text-muted">
                    Throughput
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-text-primary">
                    {formatNumber(Math.round(scanProgress.speedFilesPerSec))} files/s
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <p className="max-w-md text-xs text-text-secondary">
              Scans{" "}
              {drives.length > 0
                ? drives.map((d) => d.mountPoint.replace("\\", "")).join(" & ")
                : "your PC drives"}{" "}
              for duplicates, large files, and safe temporary clutter.
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {isScanning ? (
              <>
                {isPaused ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => void resumeScanNow()}
                  >
                    <Play className="h-4 w-4" />
                    Resume
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void pauseScanNow()}
                  >
                    <Pause className="h-4 w-4" />
                    Pause
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void stopScanNow()}
                >
                  <Square className="h-4 w-4" />
                  Stop
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="lg"
                  variant="primary"
                  onClick={() => requestQuickScanPermission(targets)}
                >
                  <Zap className="h-4 w-4" />
                  Start Quick Scan
                </Button>
                {snapshotResult && (
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    onClick={() => setActivePage("snapshot")}
                  >
                    <BarChart3 className="h-4 w-4" />
                    Open Snapshot Report
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
