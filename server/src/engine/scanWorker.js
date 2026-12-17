process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || "16";
import { parentPort, workerData } from "node:worker_threads";
import { connectDB, disconnectDB } from "../config/db.js";
import { runScan, saveScanResultToMongo, ScanControl } from "./scanner.js";

const control = new ScanControl();

parentPort?.on("message", (msg) => {
  if (msg?.type === "pause") control.pause();
  else if (msg?.type === "resume") control.resume();
  else if (msg?.type === "cancel") control.cancel();
});

async function main() {
  const { scanId, userId = null, mode, config, partialThreshold, mongoUri } = workerData;
  try {
    if (mongoUri) {
      await connectDB(mongoUri);
    }

    const result = await runScan({
      scanId,
      mode,
      config,
      partialThreshold,
      control,
      useCache: Boolean(mongoUri),
      onProgress: (ev) => {
        parentPort?.postMessage({ type: "progress", payload: ev });
      },
    });

    if (result.summary.status !== "cancelled" && mongoUri) {
      await saveScanResultToMongo(result, userId);
    }

    parentPort?.postMessage({
      type: "progress",
      payload: {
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
      },
    });

    parentPort?.postMessage({ type: "complete", payload: result });
  } catch (err) {
    parentPort?.postMessage({
      type: "failed",
      payload: {
        scanId,
        error: err?.message || "Worker scan failed",
      },
    });
  } finally {
    await disconnectDB().catch(() => {});
  }
}

main();
