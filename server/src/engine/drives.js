import fs from "node:fs";
import { execFile } from "node:child_process";

let cachedVolumeLabels = new Map();
let cachedLabelsAt = 0;
let refreshInFlight = null;
let cachedDrivesList = null;
let cachedDrivesAt = 0;
let labelTimerScheduled = false;

function scheduleVolumeLabelEnrichment() {
  if (process.platform !== "win32" || labelTimerScheduled) return;
  const now = Date.now();
  if (refreshInFlight || now - cachedLabelsAt < 60_000) return;
  labelTimerScheduled = true;
  setTimeout(() => {
    labelTimerScheduled = false;
    refreshWindowsVolumeLabelsInBackground();
  }, 3000).unref();
}

function refreshWindowsVolumeLabelsInBackground() {
  if (process.platform !== "win32") return;
  const now = Date.now();
  if (refreshInFlight || now - cachedLabelsAt < 60_000) {
    return;
  }
  const ps =
    "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2 OR DriveType=3 OR DriveType=4' | Select-Object DeviceID, VolumeName, FileSystem, DriveType, Access | ConvertTo-Json -Compress";
  refreshInFlight = new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", ps],
      { timeout: 3500 },
      (err, stdout) => {
        refreshInFlight = null;
        cachedLabelsAt = Date.now();
        if (err || !stdout) return resolve();
        try {
          const trimmed = stdout.trim();
          if (!trimmed) return resolve();
          const parsed = JSON.parse(trimmed);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          const map = new Map();
          for (const item of list) {
            if (item?.DeviceID) {
              map.set(`${item.DeviceID}\\`.toUpperCase(), {
                name: item.VolumeName || "",
                fileSystem: item.FileSystem || "NTFS",
                isRemovable: Number(item.DriveType) === 2,
                isReadOnly: Number(item.Access) === 1,
              });
            }
          }
          cachedVolumeLabels = map;
        } catch {
          // ignore parse error
        }
        resolve();
      }
    );
  });
}

/**
 * Lists local drives immediately (< 5 ms) via fs.statfsSync with short TTL caching
 * so page reloads never stall, and enriches volume labels asynchronously after initial paint.
 */
export async function listDrives({ force = false } = {}) {
  if (!force && cachedDrivesList && Date.now() - cachedDrivesAt < 10_000) {
    return cachedDrivesList;
  }

  if (process.platform !== "win32") {
    try {
      const st = fs.statfsSync("/");
      const totalBytes = Number(st.bsize) * Number(st.blocks);
      const availableBytes = Number(st.bsize) * Number(st.bavail);
      const usedBytes = Math.max(0, totalBytes - availableBytes);
      cachedDrivesList = [
        {
          name: "Root Volume",
          mountPoint: "/",
          fileSystem: "POSIX",
          totalBytes,
          usedBytes,
          availableBytes,
          usagePercent: totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0,
          isRemovable: false,
          isReadOnly: false,
          accessible: true,
          accessError: null,
        },
      ];
      cachedDrivesAt = Date.now();
      return cachedDrivesList;
    } catch (err) {
      return [
        {
          name: "Root Volume",
          mountPoint: "/",
          fileSystem: "POSIX",
          totalBytes: 0,
          usedBytes: 0,
          availableBytes: 0,
          usagePercent: 0,
          isRemovable: false,
          isReadOnly: false,
          accessible: false,
          accessError: err.message,
        },
      ];
    }
  }

  // Defer PowerShell WMI label lookup until after browser reload settles
  scheduleVolumeLabelEnrichment();

  const drives = [];
  for (let code = 65; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const mountPoint = `${letter}:\\`;
    try {
      const st = fs.statfsSync(mountPoint);
      const totalBytes = Number(st.bsize) * Number(st.blocks);
      if (totalBytes <= 0) continue;
      const availableBytes = Number(st.bsize) * Number(st.bavail);
      const usedBytes = Math.max(0, totalBytes - availableBytes);
      let accessible = true;
      let accessError = null;
      try {
        fs.accessSync(mountPoint, fs.constants.R_OK);
      } catch (accErr) {
        accessible = false;
        accessError = accErr.message;
      }

      const meta = cachedVolumeLabels.get(mountPoint.toUpperCase());
      drives.push({
        name: meta?.name || (letter === "C" ? "Windows" : "Local Disk"),
        mountPoint,
        fileSystem: meta?.fileSystem || "NTFS",
        totalBytes,
        usedBytes,
        availableBytes,
        usagePercent: totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0,
        isRemovable: meta?.isRemovable ?? false,
        isReadOnly: meta?.isReadOnly ?? false,
        accessible,
        accessError,
      });
    } catch {
      // Drive letter does not exist
    }
  }
  cachedDrivesList = drives;
  cachedDrivesAt = Date.now();
  return drives;
}

export async function getDefaultLocations() {
  const drives = await listDrives();
  const defaults = drives.filter((d) => d.accessible).map((d) => d.mountPoint);
  if (defaults.length > 0) return defaults;
  return process.platform === "win32" ? ["C:\\"] : ["/"];
}

export function checkPermissions(paths = []) {
  const isElevated = false;
  return paths.map((targetPath) => {
    try {
      if (!fs.existsSync(targetPath)) {
        return {
          path: targetPath,
          readable: false,
          writable: false,
          error: "Path does not exist or is unreachable",
          isElevated,
        };
      }
      let readable = false;
      let writable = false;
      let error = null;
      try {
        fs.accessSync(targetPath, fs.constants.R_OK);
        readable = true;
      } catch (e) {
        error = e.message;
      }
      try {
        fs.accessSync(targetPath, fs.constants.W_OK);
        writable = true;
      } catch {
        writable = false;
      }
      return {
        path: targetPath,
        readable,
        writable,
        error,
        isElevated,
      };
    } catch (err) {
      return {
        path: targetPath,
        readable: false,
        writable: false,
        error: err.message,
        isElevated,
      };
    }
  });
}
