import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DuplicateGroup } from "../models/DuplicateGroup.js";
import { Scan } from "../models/Scan.js";
import { ScanFile } from "../models/ScanFile.js";
import { findDuplicates } from "./hasher.js";
import {
  categoryLabel,
  classifyCategory,
  isExcludedNormalized,
  isProtectedPath,
  normalizeExclusions,
} from "./safety.js";

const KERNEL_TRAP_DIRS = new Set([
  "$recycle.bin",
  "system volume information",
  "$sysreset",
  "$winreagent",
]);

/**
 * Checks whether a directory is a protected OS kernel trap / recycle junction.
 * All user, developer, application, and system folders are scanned so every file is counted;
 * deletion and duplicate safety still enforce OS & driver protection via isProtectedPath().
 */
export function isQuickSkipDir(dirPath) {
  const name = path.basename(dirPath).toLowerCase();
  return KERNEL_TRAP_DIRS.has(name);
}

export class ScanControl {
  constructor() {
    this.paused = false;
    this.cancelled = false;
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
  }
  cancel() {
    this.cancelled = true;
    this.paused = false;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function extractDriveRoot(filePath) {
  if (filePath.length >= 2 && filePath[1] === ":") {
    return `${filePath[0].toUpperCase()}:\\`;
  }
  if (filePath.startsWith("/")) return "/";
  return "Other";
}

export async function collectTempCandidates(maxItems = 350) {
  const candidates = [];
  const tempDirs = [[os.tmpdir(), "User Temp"]];
  if (process.platform === "win32") {
    if (fs.existsSync("C:\\Windows\\Temp")) {
      tempDirs.push(["C:\\Windows\\Temp", "Windows Temp"]);
    }
    const localApp = process.env.LOCALAPPDATA;
    if (localApp) {
      const crash = path.join(localApp, "CrashDumps");
      if (fs.existsSync(crash)) tempDirs.push([crash, "CrashDumps"]);
    }
  }

  const seen = new Set();
  for (const [root, label] of tempDirs) {
    try {
      const rootStat = await fs.promises.lstat(root);
      if (rootStat.isSymbolicLink()) continue;
    } catch {
      continue;
    }
    const queue = [[root, 0]];
    while (queue.length > 0 && candidates.length < maxItems) {
      const [dir, depth] = queue.shift();
      if (depth > 4) continue;
      let dirHandle;
      try {
        dirHandle = await fs.promises.opendir(dir);
        for await (const entry of dirHandle) {
          if (candidates.length >= maxItems) break;
          if (entry.isSymbolicLink()) continue;
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            queue.push([fullPath, depth + 1]);
          } else if (entry.isFile()) {
            if (isProtectedPath(fullPath) || seen.has(fullPath)) continue;
            seen.add(fullPath);
            try {
              const st = await fs.promises.lstat(fullPath);
              candidates.push({
                path: fullPath,
                name: entry.name,
                parentDir: dir,
                sizeBytes: st.size,
                modifiedAt: Math.floor(st.mtimeMs / 1000),
                sourceLabel: label,
              });
            } catch {
              // ignore transient temp file
            }
          }
        }
      } catch {
        // skip inaccessible temp directory
      }
    }
  }

  candidates.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return candidates;
}

export function quickToCustom(cfg) {
  return {
    targets: cfg.targets || [],
    categories: [
      "images",
      "videos",
      "documents",
      "audio",
      "applications",
      "archives",
      "temporary",
      "other",
    ],
    minFileSizeBytes: 0,
    largeFileThresholdBytes: cfg.largeFileThresholdBytes || 100 * 1024 * 1024,
    oldFileDaysThreshold: 90,
    minDuplicateSizeBytes: Math.max(cfg.minDuplicateSizeBytes || 0, 65536),
    exclusions: cfg.exclusions || [],
    maxConcurrency: Math.max(cfg.maxConcurrency || 12, 8),
    computeDuplicates: true,
  };
}

/**
 * Executes a concurrent asynchronous filesystem scan, detects duplicates,
 * aggregates folder/category/drive telemetry, and emits live progress updates.
 */
export async function runScan({
  scanId,
  mode,
  config,
  partialThreshold = 16384,
  control = new ScanControl(),
  useCache = true,
  onProgress = () => {},
}) {
  const startedAt = Math.floor(Date.now() / 1000);
  const startMs = Date.now();
  const isQuick = mode === "quick";
  const workerCount = Math.max(1, Math.min(16, isQuick ? Math.max(config.maxConcurrency || 12, 8) : config.maxConcurrency || 12));
  const normExclusions = normalizeExclusions(config.exclusions || []);
  const allowedCats = new Set(config.categories || []);
  const filterByCat = allowedCats.size > 0 && allowedCats.size < 8;
  const minFileSize = config.minFileSizeBytes || 0;

  let filesScanned = 0;
  let foldersScanned = 0;
  let bytesAnalyzed = 0;
  let skippedFiles = 0;
  let permErrors = 0;
  let maxProgress = 1;
  let lastEmitMs = 0;
  let currentFolder = (config.targets && config.targets[0]) || "";
  let currentFile = "";

  const allFiles = [];
  const directFolderStats = new Map();
  const errors = [];
  const visitedDirs = new Set();

  const queue = [];
  let expectedTotalBytes = 0;
  let allTargetsAreDrives = (config.targets || []).length > 0;
  for (const t of config.targets || []) {
    if (t && fs.existsSync(t)) {
      queue.push(t);
      const isRoot = /^[A-Za-z]:\\?$/.test(t) || t === "/";
      if (isRoot) {
        try {
          const st = fs.statfsSync(t);
          const used = Math.max(
            0,
            Number(st.bsize) * Number(st.blocks) - Number(st.bsize) * Number(st.bavail)
          );
          expectedTotalBytes += used;
        } catch {
          allTargetsAreDrives = false;
        }
      } else {
        allTargetsAreDrives = false;
      }
    }
  }

  onProgress({
    scanId,
    status: "running",
    phase: "Starting scan",
    progressPercent: maxProgress,
    filesScanned: 0,
    foldersScanned: 0,
    bytesAnalyzed: 0,
    currentFolder,
    currentFile,
    speedFilesPerSec: 0,
    etaSeconds: null,
    permissionErrors: 0,
    skippedFiles: 0,
  });

  let inFlight = 0;
  const ceiling = config.computeDuplicates ? 78 : 94;

  const maybeEmitProgress = () => {
    const now = Date.now();
    if (now - lastEmitMs < 100 || control.cancelled) return;
    lastEmitMs = now;
    const elapsedSec = Math.max(0.05, (now - startMs) / 1000);
    const pending = queue.length + inFlight;
    const bytePct =
      allTargetsAreDrives && expectedTotalBytes > 0
        ? ceiling * Math.min(0.99, bytesAnalyzed / expectedTotalBytes)
        : ceiling * (foldersScanned / (foldersScanned + pending * 1.5 + 25));
    const discoveryFloor =
      allTargetsAreDrives && expectedTotalBytes > 0
        ? Math.min(10, Math.floor((filesScanned + foldersScanned * 4) / 2500))
        : 0;
    const rawPct = Math.max(bytePct, discoveryFloor);
    const cappedNext = Math.min(rawPct, maxProgress + 1);
    maxProgress = Math.max(maxProgress, Math.min(ceiling, cappedNext));
    onProgress({
      scanId,
      status: control.paused ? "paused" : "running",
      phase: control.paused ? "Paused" : "Scanning files",
      progressPercent: maxProgress,
      filesScanned,
      foldersScanned,
      bytesAnalyzed,
      currentFolder,
      currentFile,
      speedFilesPerSec: filesScanned / elapsedSec,
      etaSeconds: null,
      permissionErrors: permErrors,
      skippedFiles,
    });
  };

  async function processDirectory(dirPath) {
    while (control.paused && !control.cancelled) {
      maybeEmitProgress();
      await sleep(75);
    }
    if (control.cancelled) return;

    const norm = dirPath.replace(/\//g, "\\").toLowerCase();
    if (visitedDirs.has(norm)) return;
    visitedDirs.add(norm);

    if (isExcludedNormalized(dirPath, normExclusions)) {
      skippedFiles++;
      return;
    }

    if (dirPath.length > 3) {
      try {
        const st = await fs.promises.lstat(dirPath);
        if (st.isSymbolicLink()) {
          skippedFiles++;
          return;
        }
      } catch {
        skippedFiles++;
        return;
      }
    }

    let entries;
    try {
      entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    } catch (err) {
      const isPerm = err.code === "EACCES" || err.code === "EPERM";
      if (isPerm) permErrors++;
      if (errors.length < 1000) {
        errors.push({
          path: dirPath,
          reason: err.message,
          isPermissionError: isPerm,
        });
      }
      return;
    }

    let dirBytes = 0;
    let dirFileCount = 0;
    let subCount = 0;
    const subdirs = [];
    const fileCandidates = [];

    for (const entry of entries) {
      if (control.cancelled) break;
      if (entry.isSymbolicLink()) {
        skippedFiles++;
        continue;
      }

      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (!isExcludedNormalized(fullPath, normExclusions) && !isQuickSkipDir(fullPath)) {
          subdirs.push(fullPath);
          subCount++;
        } else {
          skippedFiles++;
        }
      } else {
        const dotIdx = entry.name.lastIndexOf(".");
        const ext = dotIdx > 0 ? entry.name.slice(dotIdx + 1).toLowerCase() : "";
        const category = classifyCategory(ext, fullPath.toLowerCase());
        if (filterByCat && !allowedCats.has(category)) {
          skippedFiles++;
          continue;
        }
        fileCandidates.push({ name: entry.name, fullPath, ext, category });
      }
    }

    // Batch file lstat calls concurrently in chunks of 64 to inspect every accessible regular file fast
    for (let i = 0; i < fileCandidates.length; i += 64) {
      while (control.paused && !control.cancelled) {
        maybeEmitProgress();
        await sleep(75);
      }
      if (control.cancelled) break;

      const chunk = fileCandidates.slice(i, i + 64);
      const stats = await Promise.all(
        chunk.map((item) =>
          fs.promises
            .lstat(item.fullPath)
            .then((st) => ({ ok: true, st, item }))
            .catch((err) => ({ ok: false, err, item }))
        )
      );

      for (const res of stats) {
        if (!res.ok) {
          const isPerm = res.err.code === "EACCES" || res.err.code === "EPERM";
          if (isPerm) permErrors++;
          if (errors.length < 1000) {
            errors.push({
              path: res.item.fullPath,
              reason: res.err.message,
              isPermissionError: isPerm,
            });
          }
          continue;
        }

        const st = res.st;
        if (st.isSymbolicLink() || !st.isFile()) {
          skippedFiles++;
          continue;
        }
        const sizeBytes = st.size;
        if (sizeBytes < minFileSize) {
          skippedFiles++;
          continue;
        }

        const modifiedAt = Math.floor(st.mtimeMs / 1000);
        const accessedAt = st.atimeMs > 0 ? Math.floor(st.atimeMs / 1000) : null;
        const accessReliable = Boolean(accessedAt && accessedAt > 0 && accessedAt >= modifiedAt);

        dirBytes += sizeBytes;
        dirFileCount++;
        bytesAnalyzed += sizeBytes;
        filesScanned++;
        currentFile = res.item.name;

        allFiles.push({
          path: res.item.fullPath,
          name: res.item.name,
          parentDir: dirPath,
          extension: res.item.ext,
          category: res.item.category,
          sizeBytes,
          modifiedAt,
          accessedAt,
          accessReliable,
          isProtected: isProtectedPath(res.item.fullPath),
          hash: null,
        });
      }
      maybeEmitProgress();
    }

    foldersScanned++;
    currentFolder = dirPath;
    directFolderStats.set(dirPath, [dirBytes, dirFileCount, subCount]);
    for (const sd of subdirs) queue.push(sd);
    maybeEmitProgress();
  }

  // Concurrent BFS worker pool
  while ((queue.length > 0 || inFlight > 0) && !control.cancelled) {
    const batch = [];
    while (queue.length > 0 && inFlight < workerCount) {
      const nextDir = queue.shift();
      if (!nextDir) break;
      inFlight++;
      batch.push(
        processDirectory(nextDir).finally(() => {
          inFlight--;
        })
      );
    }
    if (batch.length > 0) {
      await Promise.all(batch);
    } else {
      await sleep(10);
    }
  }

  if (control.cancelled) {
    return {
      summary: {
        scanId,
        mode,
        startedAt,
        finishedAt: Math.floor(Date.now() / 1000),
        durationMs: Date.now() - startMs,
        targets: config.targets || [],
        filesScanned,
        foldersScanned,
        totalBytesAnalyzed: bytesAnalyzed,
        duplicateGroupsCount: 0,
        duplicateFilesCount: 0,
        duplicateRecoverableBytes: 0,
        largeFilesCount: 0,
        oldFilesCount: 0,
        tempFilesCount: 0,
        tempBytes: 0,
        potentiallyRecoverableBytes: 0,
        permissionErrorsCount: errors.length,
        skippedFilesCount: skippedFiles,
        status: "cancelled",
      },
      categories: [],
      largestFolders: [],
      duplicateGroups: [],
      largeFiles: [],
      oldFiles: [],
      tempCandidates: [],
      errors: [],
      driveStats: [],
    };
  }

  let duplicateGroups = [];
  if (config.computeDuplicates) {
    maxProgress = Math.max(maxProgress, 80);
    onProgress({
      scanId,
      status: "running",
      phase: "Checking duplicates",
      progressPercent: maxProgress,
      filesScanned,
      foldersScanned,
      bytesAnalyzed,
      currentFolder: "Comparing file sizes & SHA-256 hashes",
      currentFile,
      speedFilesPerSec: filesScanned / Math.max(0.05, (Date.now() - startMs) / 1000),
      etaSeconds: null,
      permissionErrors: permErrors,
      skippedFiles,
    });

    duplicateGroups = await findDuplicates({
      files: allFiles,
      minSizeBytes: Math.max(1, config.minDuplicateSizeBytes || 1024),
      partialThreshold,
      maxConcurrency: workerCount,
      useCache,
      control,
      onHashProgress: (fileName, done, total) => {
        if (control.cancelled || control.paused) return;
        const pct = total > 0 ? 80 + 16 * (done / total) : 96;
        maxProgress = Math.max(maxProgress, pct);
        onProgress({
          scanId,
          status: "running",
          phase: "Checking duplicates",
          progressPercent: maxProgress,
          filesScanned,
          foldersScanned,
          bytesAnalyzed,
          currentFolder: `Verifying duplicate hashes (${done}/${total})`,
          currentFile: fileName,
          speedFilesPerSec: filesScanned / Math.max(0.05, (Date.now() - startMs) / 1000),
          etaSeconds: null,
          permissionErrors: permErrors,
          skippedFiles,
        });
      },
    });
  }

  const allCatKeys = [
    "images",
    "videos",
    "documents",
    "audio",
    "applications",
    "archives",
    "temporary",
    "other",
  ];
  const catTotals = new Map(allCatKeys.map((k) => [k, [0, 0]]));
  for (const f of allFiles) {
    const entry = catTotals.get(f.category) || [0, 0];
    entry[0] += f.sizeBytes;
    entry[1] += 1;
    catTotals.set(f.category, entry);
  }
  const categories = allCatKeys.map((k) => {
    const [sizeBytes, fileCount] = catTotals.get(k) || [0, 0];
    return { category: k, label: categoryLabel(k), sizeBytes, fileCount };
  });

  // Cumulative folder sizing using zero-alloc slicing
  const cumulativeFolders = new Map();
  for (const [dirPath, [dBytes, dFiles, dSubs]] of directFolderStats.entries()) {
    cumulativeFolders.set(dirPath, {
      path: dirPath,
      name: path.basename(dirPath) || dirPath,
      sizeBytes: dBytes,
      fileCount: dFiles,
      folderCount: dSubs,
    });
  }
  for (const [dirPath, [dBytes, dFiles]] of directFolderStats.entries()) {
    if (dBytes === 0 && dFiles === 0) continue;
    let cur = dirPath;
    while (true) {
      const parent = path.dirname(cur);
      if (!parent || parent === cur) break;
      const entry = cumulativeFolders.get(parent);
      if (entry) {
        entry.sizeBytes += dBytes;
        entry.fileCount += dFiles;
      }
      cur = parent;
    }
  }
  const largestFolders = Array.from(cumulativeFolders.values())
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 1500);

  const largeThreshold = config.largeFileThresholdBytes || 100 * 1024 * 1024;
  const largeFiles = allFiles
    .filter((f) => f.sizeBytes >= largeThreshold)
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 1500);

  const nowSecs = Math.floor(Date.now() / 1000);
  const oldCutoff = nowSecs - (config.oldFileDaysThreshold || 90) * 86400;
  const oldFiles = allFiles
    .filter((f) => {
      const refTs = f.accessReliable && f.accessedAt ? f.accessedAt : f.modifiedAt;
      return refTs > 0 && refTs <= oldCutoff;
    })
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 1500);

  const tempCandidates = isQuick
    ? await collectTempCandidates(350)
    : allFiles
        .filter((f) => f.category === "temporary" && !f.isProtected)
        .map((f) => ({
          path: f.path,
          name: f.name,
          parentDir: f.parentDir,
          sizeBytes: f.sizeBytes,
          modifiedAt: f.modifiedAt,
          sourceLabel: "Temporary File",
        }))
        .sort((a, b) => b.sizeBytes - a.sizeBytes)
        .slice(0, 1000);

  const duplicateFilesCount = duplicateGroups.reduce((acc, g) => acc + g.copyCount, 0);
  const duplicateRecoverableBytes = duplicateGroups.reduce((acc, g) => acc + g.recoverableBytes, 0);
  const tempBytes = tempCandidates.reduce((acc, t) => acc + t.sizeBytes, 0);

  const driveMap = new Map();
  const ensureDrv = (drv) => {
    if (!driveMap.has(drv)) {
      driveMap.set(drv, {
        drive: drv,
        filesScanned: 0,
        foldersScanned: 0,
        bytesAnalyzed: 0,
        largeFilesCount: 0,
        duplicateFilesCount: 0,
      });
    }
    return driveMap.get(drv);
  };
  for (const f of allFiles) {
    const s = ensureDrv(extractDriveRoot(f.path));
    s.filesScanned++;
    s.bytesAnalyzed += f.sizeBytes;
  }
  for (const d of directFolderStats.keys()) {
    ensureDrv(extractDriveRoot(d)).foldersScanned++;
  }
  for (const f of largeFiles) {
    ensureDrv(extractDriveRoot(f.path)).largeFilesCount++;
  }
  for (const grp of duplicateGroups) {
    for (const df of grp.files) {
      ensureDrv(extractDriveRoot(df.path)).duplicateFilesCount++;
    }
  }
  const driveStats = Array.from(driveMap.values()).sort((a, b) => a.drive.localeCompare(b.drive));

  const summary = {
    scanId,
    mode,
    startedAt,
    finishedAt: Math.floor(Date.now() / 1000),
    durationMs: Date.now() - startMs,
    targets: config.targets || [],
    filesScanned,
    foldersScanned,
    totalBytesAnalyzed: bytesAnalyzed,
    duplicateGroupsCount: duplicateGroups.length,
    duplicateFilesCount,
    duplicateRecoverableBytes,
    largeFilesCount: largeFiles.length,
    oldFilesCount: oldFiles.length,
    tempFilesCount: tempCandidates.length,
    tempBytes,
    potentiallyRecoverableBytes: duplicateRecoverableBytes + tempBytes,
    permissionErrorsCount: errors.length,
    skippedFilesCount: skippedFiles,
    status: "completed",
  };

  return {
    summary,
    categories,
    largestFolders,
    duplicateGroups,
    largeFiles,
    oldFiles,
    tempCandidates,
    errors: errors.slice(0, 500),
    driveStats,
  };
}

/**
 * Persists a completed ScanResultPayload into MongoDB collections cleanly.
 */
export async function saveScanResultToMongo(payload, userId = null) {
  const s = payload.summary;
  const writes = [
    Scan.create({
      ...s,
      userId: userId || null,
      categories: payload.categories,
      largestFolders: payload.largestFolders,
      driveStats: payload.driveStats || [],
      errors: payload.errors,
    }),
  ];

  if (payload.duplicateGroups.length > 0) {
    const dupDocs = payload.duplicateGroups.map((g) => ({
      scanId: s.scanId,
      hash: g.hash,
      sizeBytes: g.sizeBytes,
      copyCount: g.copyCount,
      recoverableBytes: g.recoverableBytes,
      category: g.category,
      files: g.files,
    }));
    for (let i = 0; i < dupDocs.length; i += 1000) {
      writes.push(
        DuplicateGroup.insertMany(dupDocs.slice(i, i + 1000), { ordered: false })
      );
    }
  }

  const fileDocs = [
    ...payload.largeFiles.map((f) => ({ ...f, scanId: s.scanId, kind: "large" })),
    ...payload.oldFiles.map((f) => ({ ...f, scanId: s.scanId, kind: "old" })),
    ...payload.tempCandidates.map((t) => ({
      scanId: s.scanId,
      kind: "temp",
      path: t.path,
      name: t.name,
      parentDir: t.parentDir,
      extension: "",
      category: "temporary",
      sizeBytes: t.sizeBytes,
      modifiedAt: t.modifiedAt,
      sourceLabel: t.sourceLabel,
    })),
  ];
  if (fileDocs.length > 0) {
    for (let i = 0; i < fileDocs.length; i += 1000) {
      writes.push(ScanFile.insertMany(fileDocs.slice(i, i + 1000), { ordered: false }));
    }
  }

  await Promise.all(writes);
}

export async function getScanPayloadById(scanId) {
  const scanDoc = await Scan.findOne({ scanId }).lean();
  if (!scanDoc) return null;

  const [dupGroups, largeFiles, oldFiles, tempDocs] = await Promise.all([
    DuplicateGroup.find({ scanId }).sort({ recoverableBytes: -1 }).lean(),
    ScanFile.find({ scanId, kind: "large" }).sort({ sizeBytes: -1 }).lean(),
    ScanFile.find({ scanId, kind: "old" }).sort({ sizeBytes: -1 }).lean(),
    ScanFile.find({ scanId, kind: "temp" }).sort({ sizeBytes: -1 }).lean(),
  ]);

  return {
    summary: {
      scanId: scanDoc.scanId,
      mode: scanDoc.mode,
      startedAt: scanDoc.startedAt,
      finishedAt: scanDoc.finishedAt,
      durationMs: scanDoc.durationMs,
      targets: scanDoc.targets,
      filesScanned: scanDoc.filesScanned,
      foldersScanned: scanDoc.foldersScanned,
      totalBytesAnalyzed: scanDoc.totalBytesAnalyzed,
      duplicateGroupsCount: scanDoc.duplicateGroupsCount,
      duplicateFilesCount: scanDoc.duplicateFilesCount,
      duplicateRecoverableBytes: scanDoc.duplicateRecoverableBytes,
      largeFilesCount: scanDoc.largeFilesCount,
      oldFilesCount: scanDoc.oldFilesCount,
      tempFilesCount: scanDoc.tempFilesCount,
      tempBytes: scanDoc.tempBytes,
      potentiallyRecoverableBytes: scanDoc.potentiallyRecoverableBytes,
      permissionErrorsCount: scanDoc.permissionErrorsCount,
      skippedFilesCount: scanDoc.skippedFilesCount,
      status: scanDoc.status,
    },
    categories: scanDoc.categories || [],
    largestFolders: scanDoc.largestFolders || [],
    duplicateGroups: dupGroups.map((g) => ({
      hash: g.hash,
      sizeBytes: g.sizeBytes,
      copyCount: g.copyCount,
      recoverableBytes: g.recoverableBytes,
      category: g.category,
      files: g.files || [],
    })),
    largeFiles,
    oldFiles,
    tempCandidates: tempDocs.map((t) => ({
      path: t.path,
      name: t.name,
      parentDir: t.parentDir,
      sizeBytes: t.sizeBytes,
      modifiedAt: t.modifiedAt,
      sourceLabel: t.sourceLabel || "Temporary File",
    })),
    errors: scanDoc.errors || [],
    driveStats: scanDoc.driveStats || [],
  };
}

export async function getFolderContents(dirPath, scanId = null) {
  if (!dirPath || !fs.existsSync(dirPath)) {
    throw new Error("Directory does not exist or is inaccessible");
  }
  const st = await fs.promises.lstat(dirPath);
  if (!st.isDirectory()) {
    throw new Error("Target path is not a directory");
  }

  const folderStatMap = new Map();
  if (scanId) {
    const scanDoc = await Scan.findOne({ scanId }, { largestFolders: 1 }).lean();
    for (const lf of scanDoc?.largestFolders || []) {
      folderStatMap.set(lf.path.toLowerCase(), lf);
    }
  }

  const folders = [];
  const files = [];
  const dirHandle = await fs.promises.opendir(dirPath);
  for await (const entry of dirHandle) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.join(dirPath, entry.name);
    try {
      const itemStat = await fs.promises.lstat(fullPath);
      if (itemStat.isSymbolicLink()) continue;
      if (itemStat.isDirectory()) {
        const indexed = folderStatMap.get(fullPath.toLowerCase());
        let hasChildren = false;
        try {
          const sub = await fs.promises.opendir(fullPath);
          const first = await sub[Symbol.asyncIterator]().next();
          hasChildren = !first.done;
          await sub.close().catch(() => {});
        } catch {
          hasChildren = false;
        }
        folders.push({
          path: fullPath,
          name: entry.name,
          sizeBytes: indexed?.sizeBytes || 0,
          fileCount: indexed?.fileCount || 0,
          hasChildren,
        });
      } else if (itemStat.isFile()) {
        const dotIdx = entry.name.lastIndexOf(".");
        const ext = dotIdx > 0 ? entry.name.slice(dotIdx + 1).toLowerCase() : "";
        const category = classifyCategory(ext, fullPath.toLowerCase());
        files.push({
          path: fullPath,
          name: entry.name,
          parentDir: dirPath,
          extension: ext,
          category,
          sizeBytes: itemStat.size,
          modifiedAt: Math.floor(itemStat.mtimeMs / 1000),
          accessedAt: itemStat.atimeMs > 0 ? Math.floor(itemStat.atimeMs / 1000) : null,
          accessReliable: false,
          isProtected: isProtectedPath(fullPath),
        });
      }
    } catch {
      // skip inaccessible item
    }
  }

  folders.sort((a, b) => b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name));
  files.sort((a, b) => b.sizeBytes - a.sizeBytes);

  const parent = path.dirname(dirPath);
  return {
    currentPath: dirPath,
    parentPath: parent && parent !== dirPath ? parent : null,
    folders,
    files,
  };
}
