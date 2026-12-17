import { EventEmitter } from "node:events";
import { Worker } from "node:worker_threads";
import mongoose from "mongoose";
import { v4 as uuidv4 } from "uuid";
import { getConnectedUri } from "../config/db.js";
import { getScanPayloadById, quickToCustom } from "../engine/scanner.js";
import { DuplicateGroup } from "../models/DuplicateGroup.js";
import { Scan } from "../models/Scan.js";
import { ScanFile } from "../models/ScanFile.js";
import { Setting } from "../models/Setting.js";
import { AppError } from "../middleware/errorHandler.js";
import { readBearerPayload } from "../utils/authToken.js";

const scanEvents = new EventEmitter();
scanEvents.setMaxListeners(50);

const activeScans = new Map();
const recentResults = new Map();
const recentErrors = new Map();
const WORKER_URL = new URL("../engine/scanWorker.js", import.meta.url);

function trackBoundedMap(map, key, value, max = 20) {
  map.set(key, value);
  if (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function getActiveMongoUri() {
  const recorded = getConnectedUri();
  if (recorded) return recorded;
  if (mongoose.connection.readyState === 1 && mongoose.connection.name) {
    return process.env.MONGODB_URI || `mongodb://127.0.0.1:27017/${mongoose.connection.name}`;
  }
  return process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/velodrive";
}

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

async function spawnBackgroundScan(mode, rawConfig, userId = null) {
  const scanId = uuidv4();
  const settings = await Setting.getOrCreateDefaults().catch(() => ({
    hashPartialThresholdBytes: 16384,
  }));
  const partialThreshold = settings.hashPartialThresholdBytes || 16384;
  const mongoUri = getActiveMongoUri();

  // Offload traversal + hashing to dedicated Worker Thread so Express HTTP/SSE never stalls
  const worker = new Worker(WORKER_URL, {
    workerData: {
      scanId,
      userId: userId || null,
      mode,
      config: rawConfig,
      partialThreshold,
      mongoUri,
    },
  });

  activeScans.set(scanId, {
    userId: userId || null,
    lastProgress: null,
    pause: () => worker.postMessage({ type: "pause" }),
    resume: () => worker.postMessage({ type: "resume" }),
    cancel: () => worker.postMessage({ type: "cancel" }),
  });

  worker.on("message", (msg) => {
    if (msg?.type === "progress") {
      const entry = activeScans.get(scanId);
      if (entry) entry.lastProgress = msg.payload;
      scanEvents.emit("scan-progress", msg.payload);
    } else if (msg?.type === "complete") {
      trackBoundedMap(recentResults, scanId, {
        userId: userId || null,
        payload: msg.payload,
      });
      scanEvents.emit("scan-complete", msg.payload);
      activeScans.delete(scanId);
    } else if (msg?.type === "failed") {
      trackBoundedMap(recentErrors, scanId, {
        userId: userId || null,
        error: msg.payload?.error || "Filesystem scan worker error",
      });
      scanEvents.emit("scan-failed", msg.payload);
      activeScans.delete(scanId);
    }
  });

  worker.on("error", (err) => {
    const errMsg = err?.message || "Filesystem scan worker error";
    trackBoundedMap(recentErrors, scanId, {
      userId: userId || null,
      error: errMsg,
    });
    scanEvents.emit("scan-failed", {
      scanId,
      error: errMsg,
    });
    activeScans.delete(scanId);
  });

  worker.on("exit", (code) => {
    if (activeScans.has(scanId)) {
      if (code && code !== 0) {
        const errMsg = `Scan worker exited unexpectedly (code ${code})`;
        trackBoundedMap(recentErrors, scanId, {
          userId: userId || null,
          error: errMsg,
        });
        scanEvents.emit("scan-failed", { scanId, error: errMsg });
      }
      activeScans.delete(scanId);
    }
  });

  return scanId;
}

export async function startQuickScan(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const cfg = normalizeScanConfig(req.body);
  const scanId = await spawnBackgroundScan("quick", quickToCustom(cfg), userId);
  res.status(202).json({ scanId });
}

export async function startDeepScan(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const cfg = normalizeScanConfig(req.body);
  const scanId = await spawnBackgroundScan("deep", cfg, userId);
  res.status(202).json({ scanId });
}

export async function startCustomScan(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const cfg = normalizeScanConfig(req.body);
  const scanId = await spawnBackgroundScan("custom", cfg, userId);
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
  res.setHeader("X-Accel-Buffering", "no");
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

export async function getScanStatus(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const { scanId } = req.params;

  const active = activeScans.get(scanId);
  if (active && (active.userId ?? null) === userId) {
    return res.json({ state: "running", progress: active.lastProgress });
  }

  const completed = recentResults.get(scanId);
  if (completed && (completed.userId ?? null) === userId) {
    return res.json({ state: "completed", result: completed.payload });
  }

  const failed = recentErrors.get(scanId);
  if (failed && (failed.userId ?? null) === userId) {
    return res.json({ state: "failed", error: failed.error });
  }

  const existing = await Scan.findOne({ scanId }).select("userId").lean();
  if (existing && (existing.userId ?? null) === userId) {
    const payload = await getScanPayloadById(scanId);
    if (payload) {
      return res.json({ state: "completed", result: payload });
    }
  }

  return res.json({ state: "missing" });
}

export async function getScanHistory(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const docs = await Scan.find({ userId })
    .sort({ finishedAt: -1 })
    .limit(50)
    .select(
      "scanId mode startedAt finishedAt durationMs targets filesScanned foldersScanned totalBytesAnalyzed duplicateGroupsCount duplicateFilesCount duplicateRecoverableBytes largeFilesCount oldFilesCount tempFilesCount tempBytes potentiallyRecoverableBytes permissionErrorsCount skippedFilesCount status -_id"
    )
    .lean();
  res.json(docs);
}

export async function getLatestScan(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const latest = await Scan.findOne({ userId }).sort({ finishedAt: -1 }).select("scanId").lean();
  if (!latest) return res.json(null);
  const payload = await getScanPayloadById(latest.scanId);
  res.json(payload);
}

export async function getScanById(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const existing = await Scan.findOne({ scanId: req.params.scanId }).select("userId").lean();
  if (!existing || (existing.userId ?? null) !== userId) {
    throw new AppError("Scan record not found", 404);
  }
  const payload = await getScanPayloadById(req.params.scanId);
  if (!payload) {
    throw new AppError("Scan record not found", 404);
  }
  res.json(payload);
}

export async function deleteScanById(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const { scanId } = req.params;
  const existing = await Scan.findOne({ scanId }).select("userId").lean();
  if (existing && (existing.userId ?? null) !== userId) {
    throw new AppError("Scan record not found", 404);
  }
  await Promise.all([
    Scan.deleteOne({ scanId }),
    DuplicateGroup.deleteMany({ scanId }),
    ScanFile.deleteMany({ scanId }),
  ]);
  res.json({ ok: true });
}
