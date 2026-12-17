import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CleanupHistory } from "../models/CleanupHistory.js";
import { DuplicateGroup } from "../models/DuplicateGroup.js";
import { Scan } from "../models/Scan.js";
import { ScanFile } from "../models/ScanFile.js";
import { validateDeletablePath } from "./safety.js";

const execFileAsync = promisify(execFile);

async function moveBatchToWindowsRecycleBin(paths) {
  if (process.platform !== "win32") {
    throw new Error("Recycle Bin API is Windows-only; enable permanent deletion or move manually.");
  }
  const tmpListFile = path.join(
    os.tmpdir(),
    `velodrive_trash_${Date.now()}_${Math.random().toString(36).slice(2)}.json`
  );
  try {
    await fs.promises.writeFile(tmpListFile, JSON.stringify(paths), "utf8");
    const psScript = `
      Add-Type -AssemblyName Microsoft.VisualBasic;
      $items = Get-Content -LiteralPath '${tmpListFile.replace(/'/g, "''")}' -Raw | ConvertFrom-Json;
      if ($items -is [string]) { $items = @($items) };
      foreach ($p in $items) {
        if (Test-Path -LiteralPath $p) {
          [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
        }
      }
    `;
    await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      { timeout: 60_000 }
    );
  } finally {
    await fs.promises.unlink(tmpListFile).catch(() => {});
  }
}

/**
 * Prunes deleted file paths from MongoDB scan records and updates duplicate counts.
 */
export async function pruneDeletedPathsFromMongo(deletedPaths) {
  if (!deletedPaths || deletedPaths.length === 0) return;

  const lowerSet = new Set(
    deletedPaths.map((p) => p.replace(/\//g, "\\").toLowerCase())
  );

  try {
    await ScanFile.deleteMany({ path: { $in: deletedPaths } });

    const groups = await DuplicateGroup.find({
      "files.path": { $in: deletedPaths },
    });

    const scanIdsAffected = new Set();
    const bulkUpdates = [];
    const idsToDelete = [];

    for (const grp of groups) {
      scanIdsAffected.add(grp.scanId);
      const remaining = grp.files.filter(
        (f) => !lowerSet.has(f.path.replace(/\//g, "\\").toLowerCase())
      );
      if (remaining.length <= 1) {
        idsToDelete.push(grp._id);
      } else {
        bulkUpdates.push({
          updateOne: {
            filter: { _id: grp._id },
            update: {
              $set: {
                files: remaining,
                copyCount: remaining.length,
                recoverableBytes: grp.sizeBytes * (remaining.length - 1),
              },
            },
          },
        });
      }
    }

    if (idsToDelete.length > 0) {
      await DuplicateGroup.deleteMany({ _id: { $in: idsToDelete } });
    }
    if (bulkUpdates.length > 0) {
      await DuplicateGroup.bulkWrite(bulkUpdates, { ordered: false });
    }

    for (const sid of scanIdsAffected) {
      const remGroups = await DuplicateGroup.find({ scanId: sid }).lean();
      const dupGroupsCount = remGroups.length;
      const dupFilesCount = remGroups.reduce((a, g) => a + g.copyCount, 0);
      const dupBytes = remGroups.reduce((a, g) => a + g.recoverableBytes, 0);
      const scanDoc = await Scan.findOne({ scanId: sid }, { tempBytes: 1 }).lean();
      const tempBytes = scanDoc?.tempBytes || 0;
      await Scan.updateOne(
        { scanId: sid },
        {
          $set: {
            duplicateGroupsCount: dupGroupsCount,
            duplicateFilesCount: dupFilesCount,
            duplicateRecoverableBytes: dupBytes,
            potentiallyRecoverableBytes: dupBytes + tempBytes,
          },
        }
      );
    }
  } catch {
    // Non-fatal if DB unavailable during standalone unit test
  }
}

/**
 * Safely deletes validated user files (Windows Recycle Bin by default, or permanent unlink)
 * and records cleanup telemetry in MongoDB.
 */
export async function deleteFiles({ paths = [], permanent = false, source = "manual", recordDb = true, userId = null }) {
  const results = new Array(paths.length);
  const validItems = [];
  let succeededCount = 0;
  let failedCount = 0;
  let reclaimedBytes = 0;
  const deletedPaths = [];

  for (let i = 0; i < paths.length; i++) {
    const rawPath = paths[i];
    try {
      const validated = validateDeletablePath(rawPath);
      const sizeBytes = fs.lstatSync(validated).size;
      validItems.push({ idx: i, rawPath, validated, sizeBytes });
    } catch (err) {
      failedCount++;
      results[i] = {
        path: rawPath,
        sizeBytes: 0,
        success: false,
        error: err.message,
      };
    }
  }

  if (permanent) {
    for (const item of validItems) {
      try {
        await fs.promises.unlink(item.validated);
        succeededCount++;
        reclaimedBytes += item.sizeBytes;
        deletedPaths.push(item.rawPath);
        results[item.idx] = {
          path: item.rawPath,
          sizeBytes: item.sizeBytes,
          success: true,
          error: null,
        };
      } catch (err) {
        failedCount++;
        results[item.idx] = {
          path: item.rawPath,
          sizeBytes: 0,
          success: false,
          error: err.message,
        };
      }
    }
  } else {
    for (let start = 0; start < validItems.length; start += 200) {
      const chunk = validItems.slice(start, start + 200);
      try {
        await moveBatchToWindowsRecycleBin(chunk.map((c) => c.validated));
      } catch {
        // Check individual existence below
      }
      for (const item of chunk) {
        if (!fs.existsSync(item.validated)) {
          succeededCount++;
          reclaimedBytes += item.sizeBytes;
          deletedPaths.push(item.rawPath);
          results[item.idx] = {
            path: item.rawPath,
            sizeBytes: item.sizeBytes,
            success: true,
            error: null,
          };
        } else {
          failedCount++;
          results[item.idx] = {
            path: item.rawPath,
            sizeBytes: 0,
            success: false,
            error: "Failed to move file to Recycle Bin",
          };
        }
      }
    }
  }

  if (recordDb) {
    if (deletedPaths.length > 0) {
      await pruneDeletedPathsFromMongo(deletedPaths);
    }
    if (succeededCount > 0 || failedCount > 0) {
      try {
        await CleanupHistory.create({
          userId: userId || null,
          executedAt: Math.floor(Date.now() / 1000),
          source,
          permanent: Boolean(permanent),
          filesDeleted: succeededCount,
          filesFailed: failedCount,
          reclaimedBytes,
        });
      } catch {
        // Non-fatal in standalone test
      }
    }
  }

  return {
    totalRequested: paths.length,
    succeededCount,
    failedCount,
    reclaimedBytes,
    permanent: Boolean(permanent),
    results,
  };
}

let cachedRecycleStats = { itemCount: 0, totalBytes: 0 };
let cachedRecycleAt = 0;

/**
 * Reads Windows $Recycle.Bin metadata ($I* index files) in parallel batches with a strict 400ms budget.
 */
export async function getRecycleBinStats() {
  if (process.platform !== "win32") {
    return { itemCount: 0, totalBytes: 0 };
  }
  const now = Date.now();
  if (now - cachedRecycleAt < 15_000) {
    return cachedRecycleStats;
  }

  const deadline = now + 400;
  let itemCount = 0;
  let totalBytes = 0;
  const headerPaths = [];

  for (let code = 67; code <= 90; code++) {
    if (Date.now() > deadline) break;
    const rbRoot = `${String.fromCharCode(code)}:\\$Recycle.Bin`;
    if (!fs.existsSync(rbRoot)) continue;
    let sidDirs = [];
    try {
      sidDirs = await fs.promises.readdir(rbRoot, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const sid of sidDirs) {
      if (!sid.isDirectory() || Date.now() > deadline) continue;
      const sidPath = path.join(rbRoot, sid.name);
      try {
        const entries = await fs.promises.readdir(sidPath, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.name.startsWith("$I")) continue;
          itemCount++;
          if (headerPaths.length < 1500) {
            headerPaths.push(path.join(sidPath, entry.name));
          }
        }
      } catch {
        // skip inaccessible SID directory
      }
    }
  }

  for (let i = 0; i < headerPaths.length; i += 64) {
    if (Date.now() > deadline) break;
    const chunk = headerPaths.slice(i, i + 64);
    const sizes = await Promise.all(
      chunk.map(async (fp) => {
        let handle;
        try {
          handle = await fs.promises.open(fp, "r");
          const buf = Buffer.allocUnsafe(16);
          const { bytesRead } = await handle.read(buf, 0, 16, 0);
          if (bytesRead >= 16) {
            const sz = Number(buf.readBigUInt64LE(8));
            return Number.isFinite(sz) && sz >= 0 ? sz : 0;
          }
          return 0;
        } catch {
          return 0;
        } finally {
          if (handle) await handle.close().catch(() => {});
        }
      })
    );
    for (const sz of sizes) totalBytes += sz;
  }

  cachedRecycleStats = { itemCount, totalBytes };
  cachedRecycleAt = Date.now();
  return cachedRecycleStats;
}

export async function emptyRecycleBin() {
  const before = await getRecycleBinStats();
  if (process.platform !== "win32") {
    return {
      totalRequested: 0,
      succeededCount: 0,
      failedCount: 0,
      reclaimedBytes: 0,
      permanent: true,
      results: [],
    };
  }
  try {
    await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Clear-RecycleBin -Force -ErrorAction Stop"],
      { timeout: 15_000 }
    );
    await CleanupHistory.create({
      executedAt: Math.floor(Date.now() / 1000),
      source: "recycle-bin",
      permanent: true,
      filesDeleted: before.itemCount,
      filesFailed: 0,
      reclaimedBytes: before.totalBytes,
    }).catch(() => {});

    return {
      totalRequested: before.itemCount,
      succeededCount: before.itemCount,
      failedCount: 0,
      reclaimedBytes: before.totalBytes,
      permanent: true,
      results: [],
    };
  } catch (err) {
    return {
      totalRequested: before.itemCount,
      succeededCount: 0,
      failedCount: before.itemCount,
      reclaimedBytes: 0,
      permanent: true,
      results: [
        {
          path: "Recycle Bin",
          sizeBytes: 0,
          success: false,
          error: err.message,
        },
      ],
    };
  }
}
