import { deleteFiles } from "../engine/deleter.js";
import { CleanupHistory } from "../models/CleanupHistory.js";
import { Setting } from "../models/Setting.js";
import { AppError } from "../middleware/errorHandler.js";
import { readBearerPayload } from "../utils/authToken.js";

export async function deleteFilesHandler(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const payload = req.body?.request || req.body;
  if (!payload || !Array.isArray(payload.paths) || payload.paths.length === 0) {
    throw new AppError("A non-empty 'paths' array is required for deletion.", 400);
  }

  const paths = payload.paths.map((p) => String(p));
  const permanent = Boolean(payload.permanent);
  const source = String(payload.source || "manual");

  const result = await deleteFiles({ paths, permanent, source, recordDb: true, userId });
  res.json(result);
}

export async function getCleanupHistoryHandler(req, res) {
  const userId = readBearerPayload(req)?.userId || null;
  const rows = await CleanupHistory.find({ userId })
    .sort({ executedAt: -1 })
    .limit(100)
    .lean();
  res.json(
    rows.map((r) => ({
      id: String(r._id),
      executedAt: r.executedAt,
      source: r.source,
      permanent: r.permanent,
      filesDeleted: r.filesDeleted,
      filesFailed: r.filesFailed,
      reclaimedBytes: r.reclaimedBytes,
    }))
  );
}

export async function getSettingsHandler(_req, res) {
  const settings = await Setting.getOrCreateDefaults();
  res.json(settings);
}

export async function updateSettingsHandler(req, res) {
  const body = req.body?.settings || req.body || {};
  const allowedThemes = new Set(["dark", "light", "system"]);
  const patch = {};

  if (body.theme !== undefined) {
    if (!allowedThemes.has(body.theme)) {
      throw new AppError("Theme must be one of 'dark', 'light', or 'system'.", 400);
    }
    patch.theme = body.theme;
  }
  if (Array.isArray(body.defaultScanLocations)) {
    patch.defaultScanLocations = body.defaultScanLocations.map(String);
  }
  if (Array.isArray(body.excludedFolders)) {
    patch.excludedFolders = body.excludedFolders.map(String);
  }
  if (body.maxConcurrency !== undefined) {
    const n = Number(body.maxConcurrency);
    if (!Number.isFinite(n) || n < 1 || n > 16) {
      throw new AppError("'maxConcurrency' must be between 1 and 16.", 400);
    }
    patch.maxConcurrency = Math.round(n);
  }
  if (body.minDuplicateSizeBytes !== undefined) {
    patch.minDuplicateSizeBytes = Math.max(0, Number(body.minDuplicateSizeBytes) || 0);
  }
  if (body.hashPartialThresholdBytes !== undefined) {
    patch.hashPartialThresholdBytes = Math.max(4096, Number(body.hashPartialThresholdBytes) || 16384);
  }
  if (body.largeFileThresholdBytes !== undefined) {
    patch.largeFileThresholdBytes = Math.max(1024, Number(body.largeFileThresholdBytes) || 100 * 1024 * 1024);
  }
  if (body.oldFileDaysThreshold !== undefined) {
    patch.oldFileDaysThreshold = Math.max(1, Number(body.oldFileDaysThreshold) || 90);
  }
  if (body.confirmBeforeRecycle !== undefined) {
    patch.confirmBeforeRecycle = Boolean(body.confirmBeforeRecycle);
  }
  if (body.doubleConfirmPermanent !== undefined) {
    patch.doubleConfirmPermanent = Boolean(body.doubleConfirmPermanent);
  }
  if (body.onboardingCompleted !== undefined) {
    patch.onboardingCompleted = Boolean(body.onboardingCompleted);
  }

  const updated = await Setting.findOneAndUpdate(
    { key: "default" },
    { $set: patch },
    { new: true, upsert: true }
  ).lean();

  res.json({
    theme: updated.theme,
    defaultScanLocations: updated.defaultScanLocations,
    excludedFolders: updated.excludedFolders,
    maxConcurrency: updated.maxConcurrency,
    minDuplicateSizeBytes: updated.minDuplicateSizeBytes,
    hashPartialThresholdBytes: updated.hashPartialThresholdBytes,
    largeFileThresholdBytes: updated.largeFileThresholdBytes,
    oldFileDaysThreshold: updated.oldFileDaysThreshold,
    confirmBeforeRecycle: updated.confirmBeforeRecycle,
    doubleConfirmPermanent: updated.doubleConfirmPermanent,
    onboardingCompleted: updated.onboardingCompleted,
  });
}
