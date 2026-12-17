import crypto from "node:crypto";
import fs from "node:fs";
import { HashCache } from "../models/HashCache.js";

const HEAD_PROBE_SIZE = 4096;
const PARTIAL_CHUNK_SIZE = 8192;
const FULL_HASH_BUF_SIZE = 1024 * 1024;
const CACHE_MIN_FILE_BYTES = 524288; // Only cache files >= 512 KB in MongoDB Atlas

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const limit = Math.max(1, Math.min(24, concurrency));

  async function next() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => next()));
  return results;
}

/**
 * Stage 2A fast 4 KB head-only fingerprint (1 sector read, zero seeks).
 */
export async function computeHeadHash4k(filePath) {
  let handle;
  try {
    handle = await fs.promises.open(filePath, "r");
    const buf = Buffer.allocUnsafe(HEAD_PROBE_SIZE);
    const { bytesRead } = await handle.read(buf, 0, HEAD_PROBE_SIZE, 0);
    return crypto.createHash("sha256").update(buf.subarray(0, bytesRead)).digest("hex");
  } finally {
    if (handle) await handle.close();
  }
}

/**
 * Stage 2B head + mid + tail partial hash for larger files.
 */
export async function computePartialHash(filePath, sizeBytes) {
  let handle;
  try {
    handle = await fs.promises.open(filePath, "r");
    const hash = crypto.createHash("sha256");
    const buf = Buffer.allocUnsafe(PARTIAL_CHUNK_SIZE);

    const head = await handle.read(buf, 0, PARTIAL_CHUNK_SIZE, 0);
    hash.update(buf.subarray(0, head.bytesRead));

    if (sizeBytes > PARTIAL_CHUNK_SIZE * 2) {
      const midPos = Math.max(0, Math.floor(sizeBytes / 2 - PARTIAL_CHUNK_SIZE / 2));
      const mid = await handle.read(buf, 0, PARTIAL_CHUNK_SIZE, midPos);
      hash.update(buf.subarray(0, mid.bytesRead));
    }

    if (sizeBytes > PARTIAL_CHUNK_SIZE) {
      const tailPos = Math.max(0, sizeBytes - PARTIAL_CHUNK_SIZE);
      const tail = await handle.read(buf, 0, PARTIAL_CHUNK_SIZE, tailPos);
      hash.update(buf.subarray(0, tail.bytesRead));
    }

    return hash.digest("hex");
  } finally {
    if (handle) await handle.close();
  }
}

/**
 * Full streaming cryptographic SHA-256 content hash respecting pause and cancellation.
 */
export async function computeFullHash(filePath, control = { paused: false, cancelled: false }) {
  let handle;
  try {
    handle = await fs.promises.open(filePath, "r");
    const hash = crypto.createHash("sha256");
    const buf = Buffer.allocUnsafe(FULL_HASH_BUF_SIZE);
    let offset = 0;

    while (true) {
      while (control.paused && !control.cancelled) {
        await sleep(60);
      }
      if (control.cancelled) {
        throw new Error("Cancelled");
      }
      const { bytesRead } = await handle.read(buf, 0, FULL_HASH_BUF_SIZE, offset);
      if (bytesRead === 0) break;
      hash.update(buf.subarray(0, bytesRead));
      offset += bytesRead;
    }

    return hash.digest("hex");
  } finally {
    if (handle) await handle.close();
  }
}

/**
 * Detects exact content-identical duplicate files using a 3-stage adaptive sieve
 * and MongoDB hash caching.
 */
export async function findDuplicates({
  files,
  minSizeBytes = 1024,
  partialThreshold = 16384,
  maxConcurrency = 8,
  useCache = true,
  control = { paused: false, cancelled: false },
  onHashProgress = () => {},
}) {
  const bySize = new Map();
  for (const f of files) {
    if (!f.isProtected && f.sizeBytes >= minSizeBytes) {
      const arr = bySize.get(f.sizeBytes);
      if (arr) arr.push(f);
      else bySize.set(f.sizeBytes, [f]);
    }
  }

  const candidateBuckets = [];
  for (const [size, list] of bySize.entries()) {
    if (list.length >= 2) candidateBuckets.push([size, list]);
  }
  if (candidateBuckets.length === 0 || control.cancelled) {
    return [];
  }

  // Bulk load cache entries concurrently only for files >= 512 KB (avoids WAN Atlas stalls on small files)
  const cacheMap = new Map();
  if (useCache) {
    const candidatePaths = candidateBuckets
      .filter(([size]) => size >= CACHE_MIN_FILE_BYTES)
      .flatMap(([, list]) => list.map((f) => f.path));
    const chunks = [];
    for (let i = 0; i < candidatePaths.length; i += 2000) {
      chunks.push(candidatePaths.slice(i, i + 2000));
    }
    for (let i = 0; i < chunks.length; i += 4) {
      const batch = chunks.slice(i, i + 4);
      const results = await Promise.all(
        batch.map((chunk) =>
          HashCache.find({ path: { $in: chunk } })
            .lean()
            .catch(() => [])
        )
      );
      for (const docs of results) {
        for (const doc of docs) {
          cacheMap.set(doc.path, doc);
        }
      }
    }
  }

  const cachedOrComputed = [];
  const partialCandidates = [];
  const needsFullHash = [];
  const effectivePartial = Math.min(partialThreshold, 16384);

  for (const [size, bucket] of candidateBuckets) {
    const allCached = bucket.every((entry) => {
      const hit = cacheMap.get(entry.path);
      return hit && hit.sizeBytes === entry.sizeBytes && hit.modifiedAt === entry.modifiedAt;
    });
    if (allCached) {
      for (const entry of bucket) {
        cachedOrComputed.push([cacheMap.get(entry.path).fullHash, entry]);
      }
      continue;
    }

    if (size > effectivePartial) {
      partialCandidates.push(...bucket);
    } else {
      needsFullHash.push(...bucket);
    }
  }

  const probeConcurrency = Math.max(16, Math.min(24, maxConcurrency * 2));
  let lastProgressAt = 0;
  const emitThrottled = (fileName, done, total) => {
    const now = Date.now();
    if (done === total || now - lastProgressAt >= 100) {
      lastProgressAt = now;
      onHashProgress(fileName, done, total);
    }
  };

  // Stage 2A: Fast 4 KB head check
  const midTailCandidates = [];
  if (partialCandidates.length > 0 && !control.cancelled) {
    let headDone = 0;
    onHashProgress(partialCandidates[0].name, 0, partialCandidates.length);
    const headResults = await runWithConcurrency(partialCandidates, probeConcurrency, async (entry) => {
      while (control.paused && !control.cancelled) await sleep(60);
      if (control.cancelled) return null;
      try {
        const h = await computeHeadHash4k(entry.path);
        headDone++;
        emitThrottled(entry.name, headDone, partialCandidates.length);
        return [entry.sizeBytes, h, entry];
      } catch {
        headDone++;
        return null;
      }
    });

    const byHead = new Map();
    for (const item of headResults) {
      if (!item) continue;
      const key = `${item[0]}:${item[1]}`;
      const list = byHead.get(key);
      if (list) list.push(item[2]);
      else byHead.set(key, [item[2]]);
    }

    for (const list of byHead.values()) {
      if (list.length >= 2) {
        if (list[0].sizeBytes > 128 * 1024) {
          midTailCandidates.push(...list);
        } else {
          needsFullHash.push(...list);
        }
      }
    }
  }

  // Stage 2B: Head + mid + tail sample check for > 128 KB files (with live progress so UI never stalls)
  if (midTailCandidates.length > 0 && !control.cancelled) {
    let partialDone = 0;
    onHashProgress(midTailCandidates[0].name, 0, midTailCandidates.length);
    const partialResults = await runWithConcurrency(midTailCandidates, probeConcurrency, async (entry) => {
      while (control.paused && !control.cancelled) await sleep(60);
      if (control.cancelled) return null;
      try {
        const ph = await computePartialHash(entry.path, entry.sizeBytes);
        partialDone++;
        emitThrottled(entry.name, partialDone, midTailCandidates.length);
        return [entry.sizeBytes, ph, entry];
      } catch {
        partialDone++;
        return null;
      }
    });

    const byPartial = new Map();
    for (const item of partialResults) {
      if (!item) continue;
      const key = `${item[0]}:${item[1]}`;
      const list = byPartial.get(key);
      if (list) list.push(item[2]);
      else byPartial.set(key, [item[2]]);
    }

    for (const list of byPartial.values()) {
      if (list.length >= 2) {
        needsFullHash.push(...list);
      }
    }
  }

  if (control.cancelled) return [];

  const uncached = [];
  for (const entry of needsFullHash) {
    const hit = cacheMap.get(entry.path);
    if (hit && hit.sizeBytes === entry.sizeBytes && hit.modifiedAt === entry.modifiedAt) {
      cachedOrComputed.push([hit.fullHash, entry]);
    } else {
      uncached.push(entry);
    }
  }

  // Stage 3: Full streaming SHA-256 verification
  if (uncached.length > 0 && !control.cancelled) {
    let done = 0;
    onHashProgress(uncached[0].name, 0, uncached.length);
    const fullResults = await runWithConcurrency(uncached, maxConcurrency, async (entry) => {
      while (control.paused && !control.cancelled) await sleep(60);
      if (control.cancelled) return null;
      try {
        const fullHash = await computeFullHash(entry.path, control);
        done++;
        emitThrottled(entry.name, done, uncached.length);
        return [fullHash, entry];
      } catch {
        done++;
        return null;
      }
    });

    if (control.cancelled) return [];

    const bulkOps = [];
    const nowSec = Math.floor(Date.now() / 1000);
    for (const item of fullResults) {
      if (!item) continue;
      const [fullHash, entry] = item;
      cachedOrComputed.push([fullHash, entry]);
      if (useCache && entry.sizeBytes >= CACHE_MIN_FILE_BYTES) {
        bulkOps.push({
          updateOne: {
            filter: { path: entry.path },
            update: {
              $set: {
                sizeBytes: entry.sizeBytes,
                modifiedAt: entry.modifiedAt,
                fullHash,
                updatedAt: nowSec,
              },
            },
            upsert: true,
          },
        });
      }
    }

    if (useCache && bulkOps.length > 0) {
      try {
        const writeBatches = [];
        for (let i = 0; i < bulkOps.length; i += 1000) {
          writeBatches.push(
            HashCache.bulkWrite(bulkOps.slice(i, i + 1000), { ordered: false }).catch(() => {})
          );
        }
        await Promise.all(writeBatches);
      } catch {
        // Non-fatal cache write failure
      }
    }
  }

  const groupsMap = new Map();
  for (const [fullHash, entry] of cachedOrComputed) {
    const key = `${entry.sizeBytes}:${fullHash}`;
    const list = groupsMap.get(key);
    if (list) list.push(entry);
    else groupsMap.set(key, [entry]);
  }

  const groups = [];
  for (const [key, list] of groupsMap.entries()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.modifiedAt - b.modifiedAt || a.path.localeCompare(b.path));
    const sizeBytes = list[0].sizeBytes;
    const hash = key.slice(String(sizeBytes).length + 1);
    const copyCount = list.length;
    groups.push({
      hash,
      sizeBytes,
      copyCount,
      recoverableBytes: sizeBytes * (copyCount - 1),
      category: list[0].category,
      files: list.map((f) => ({
        path: f.path,
        name: f.name,
        parentDir: f.parentDir,
        sizeBytes: f.sizeBytes,
        category: f.category,
        modifiedAt: f.modifiedAt,
        isProtected: Boolean(f.isProtected),
      })),
    });
  }

  groups.sort((a, b) => b.recoverableBytes - a.recoverableBytes);
  return groups;
}
