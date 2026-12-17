import fs from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

let cachedVolumeLabels = null;
let cachedLabelsAt = 0;

async function getWindowsVolumeInfoMap() {
  if (process.platform !== "win32") return new Map();
  const now = Date.now();
  if (cachedVolumeLabels && now - cachedLabelsAt < 60_000) {
    return cachedVolumeLabels;
  }
  const map = new Map();
  try {
    const ps =
      "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2 OR DriveType=3 OR DriveType=4' | Select-Object DeviceID, VolumeName, FileSystem, DriveType, Access | ConvertTo-Json -Compress";
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", ps],
      { timeout: 4000 }
    );
    const trimmed = stdout.trim();
    if (trimmed) {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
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
    }
  } catch {
    // Fallback gracefully to direct statfs probing
  }
  cachedVolumeLabels = map;
  cachedLabelsAt = now;
  return map;
}

/**
 * Lists local drives with real filesystem capacity, usage, and accessibility telemetry.
 */
export async function listDrives() {
  if (process.platform !== "win32") {
    try {
      const st = fs.statfsSync("/");
      const totalBytes = Number(st.bsize) * Number(st.blocks);
      const availableBytes = Number(st.bsize) * Number(st.bavail);
      const usedBytes = Math.max(0, totalBytes - availableBytes);
      return [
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

  const labels = await getWindowsVolumeInfoMap();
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

      const meta = labels.get(mountPoint.toUpperCase());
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
      // Drive letter does not exist or has no media
    }
  }
  return drives;
}

export async function getDefaultLocations() {
  const drives = await listDrives();
  const accessible = drives.filter((d) => d.accessible).map((d) => d.mountPoint);
  if (accessible.length > 0) return accessible;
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
