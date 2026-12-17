import { EventEmitter } from "node:events";
import { v4 as uuidv4 } from "uuid";
import {
  getScanPayloadById,
  quickToCustom,
  runScan,
  saveScanResultToMongo,
  ScanControl,
} from "../engine/scanner.js";
import { DuplicateGroup } from "../models/DuplicateGroup.js";
import { Scan } from "../models/Scan.js";
import { ScanFile } from "../models/ScanFile.js";
import { Setting } from "../models/Setting.js";
import { AppError } from "../middleware/errorHandler.js";

const scanEvents = new EventEmitter();
scanEvents.setMaxListeners(50);

const activeScans = new Map();

function normalizeScanConfig(body) {
  const cfg = body?.config || body;
  if (!cfg || !Array.isArray(cfg.targets) || cfg.targets.length === 0) {
    throw new AppError("At least one scan target directory or drive is required.", 400);
  }
  const cleanTargets = cfg.targets.map((t) => String(t).trim()).filter(Boolean);
  if (cleanTargets.length === 0) {
    throw new AppError("Scan targets cannot be empty.", 400);
  }
  return {
    ...cfg,
    targets: cleanTargets,
    exclusions: Array.isArray(cfg.exclusions) ? cfg.exclusions.map(String) : [],
    maxConcurrency: Math.min(16, Math.max(1, Number(cfg.maxConcurrency) || 8)),
  };
}

async function spawnBackgroundScan(mode, rawConfig) {
  const scanId = uuidv4();
  const control = new ScanControl();
  activeScans.set(scanId, control);

  const settings = await Setting.getOrCreateDefaults().catch(() => ({
    hashPartialThresholdBytes: 16384,
  }));
  const partialThreshold = settings.hashPartialThresholdBytes || 16384;

  // Execute asynchronously so HTTP response returns scanId immediately
  setImmediate(async () => {
    try {
      const result = await runScan({
        scanId,
        mode,
        config: rawConfig,
        partialThreshold,
        control,
        useCache: true,
        onProgress: (ev) => {
          scanEvents.emit("scan-progress", ev);
        },
      });

      if (result.summary.status !== "cancelled") {
        await saveScanResultToMongo(result);
      }

      scanEvents.emit("scan-progress", {
        scanId,
        status: result.summary.status,
        phase: result.summary.status === "cancelled" ? "Cancelled" : "Completed",
        progressPercent: result.summary.status === "cancelled" ? 0 : 100,
        filesScanned: result.summary.filesScanned,
        foldersScanned: result.summary.foldersScanned,
        bytesAnalyzed: result.summary.totalBytesAnalyzed,
        currentFolder: "",
        currentFile: "",
        speedFilesPerSec: 0,
        etaSeconds: 0,
        permissionErrors: result.summary.permissionErrorsCount,
        skippedFiles: result.summary.skippedFilesCount,
      });

      scanEvents.emit("scan-complete", result);
    } catch (err) {
      scanEvents.emit("scan-failed", {
        scanId,
        error: err?.message || "Filesystem scan failed",
      });
    } finally {
      activeScans.delete(scanId);
    }
  });

  return scanId;
}

export async function startQuickScan(req, res) {
  const cfg = normalizeScanConfig(req.body);
  const scanId = await spawnBackgroundScan("quick", quickToCustom(cfg));
  res.status(202).json({ scanId });
}

export async function startDeepScan(req, res) {
  const cfg = normalizeScanConfig(req.body);
  const scanId = await spawnBackgroundScan("deep", cfg);
  res.status(202).json({ scanId });
}

export async function startCustomScan(req, res) {
  const cfg = normalizeScanConfig(req.body);
  const scanId = await spawnBackgroundScan("custom", cfg);
  res.status(202).json({ scanId });
}

export async function pauseScan(req, res) {
  const ctrl = activeScans.get(req.params.scanId);
  if (ctrl) ctrl.pause();
  res.json({ ok: true });
}

export async function resumeScan(req, res) {
  const ctrl = activeScans.get(req.params.scanId);
  if (ctrl) ctrl.resume();
  res.json({ ok: true });
}

export async function cancelScan(req, res) {
  const ctrl = activeScans.get(req.params.scanId);
  if (ctrl) ctrl.cancel();
  res.json({ ok: true });
}

export function streamScanEvents(req, res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (eventName, payload) => {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  sendEvent("connected", { ok: true });

  const onProgress = (ev) => sendEvent("scan-progress", ev);
  const onComplete = (resPayload) => sendEvent("scan-complete", resPayload);
  const onFailed = (errPayload) => sendEvent("scan-failed", errPayload);

  scanEvents.on("scan-progress", onProgress);
  scanEvents.on("scan-complete", onComplete);
  scanEvents.on("scan-failed", onFailed);

  const keepAlive = setInterval(() => {
    res.write(": ping\n\n");
  }, 15_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    scanEvents.off("scan-progress", onProgress);
    scanEvents.off("scan-complete", onComplete);
    scanEvents.off("scan-failed", onFailed);
  });
}

export async function getScanHistory(_req, res) {
  const docs = await Scan.find({})
    .sort({ finishedAt: -1 })
    .limit(50)
    .select(
      "scanId mode startedAt finishedAt durationMs targets filesScanned foldersScanned totalBytesAnalyzed duplicateGroupsCount duplicateFilesCount duplicateRecoverableBytes largeFilesCount oldFilesCount tempFilesCount tempBytes potentiallyRecoverableBytes permissionErrorsCount skippedFilesCount status -_id"
    )
    .lean();
  res.json(docs);
}

export async function getLatestScan(_req, res) {
  const latest = await Scan.findOne({}).sort({ finishedAt: -1 }).select("scanId").lean();
  if (!latest) return res.json(null);
  const payload = await getScanPayloadById(latest.scanId);
  res.json(payload);
}

export async function getScanById(req, res) {
  const payload = await getScanPayloadById(req.params.scanId);
  if (!payload) {
    throw new AppError("Scan record not found", 404);
  }
  res.json(payload);
}

export async function deleteScanById(req, res) {
  const { scanId } = req.params;
  await Promise.all([
    Scan.deleteOne({ scanId }),
    DuplicateGroup.deleteMany({ scanId }),
    ScanFile.deleteMany({ scanId }),
  ]);
  res.json({ ok: true });
}
