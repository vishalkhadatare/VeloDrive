import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import mongoose from "mongoose";
import { checkPermissions, getDefaultLocations, listDrives } from "../engine/drives.js";
import { emptyRecycleBin, getRecycleBinStats } from "../engine/deleter.js";
import { collectTempCandidates, getFolderContents } from "../engine/scanner.js";
import { Setting } from "../models/Setting.js";
import { User, toPublicUser } from "../models/User.js";
import { readBearerPayload } from "../utils/authToken.js";
import { AppError } from "../middleware/errorHandler.js";

export function getHealth(_req, res) {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    ok: dbReady,
    service: "VeloDrive Express + MongoDB Engine",
    mongoConnected: dbReady,
    uptimeSeconds: Math.round(process.uptime()),
  });
}

export async function getBootstrapHandler(req, res) {
  const tokenPayload = readBearerPayload(req);
  const [settings, drives, userDoc] = await Promise.all([
    Setting.getOrCreateDefaults(),
    listDrives(),
    tokenPayload?.userId ? User.findById(tokenPayload.userId).lean().catch(() => null) : null,
  ]);
  const accessible = drives.filter((d) => d.accessible).map((d) => d.mountPoint);
  const defaultLocations =
    accessible.length > 0 ? accessible : process.platform === "win32" ? ["C:\\"] : ["/"];
  res.json({
    settings,
    drives,
    defaultLocations,
    user: userDoc ? toPublicUser(userDoc) : null,
  });
}

export async function getDrivesHandler(req, res) {
  const force = req.query.fresh === "1";
  const drives = await listDrives({ force });
  res.json(drives);
}

export async function getDefaultLocationsHandler(_req, res) {
  const locations = await getDefaultLocations();
  res.json(locations);
}

export function checkPermissionsHandler(req, res) {
  const { paths } = req.body || {};
  if (!Array.isArray(paths)) {
    throw new AppError("'paths' must be an array of filesystem strings.", 400);
  }
  res.json(checkPermissions(paths.map(String)));
}

export async function getFolderContentsHandler(req, res) {
  const dirPath = req.query.path ? String(req.query.path) : "";
  const scanId = req.query.scanId ? String(req.query.scanId) : null;
  if (!dirPath) {
    throw new AppError("Query parameter 'path' is required.", 400);
  }
  try {
    const data = await getFolderContents(dirPath, scanId);
    res.json(data);
  } catch (err) {
    throw new AppError(err.message, 400);
  }
}

export async function getTempCandidatesHandler(_req, res) {
  const items = await collectTempCandidates(500);
  res.json(items);
}

export async function getRecycleBinHandler(_req, res) {
  const stats = await getRecycleBinStats();
  res.json(stats);
}

export async function emptyRecycleBinHandler(_req, res) {
  const result = await emptyRecycleBin();
  res.json(result);
}

const IMAGE_PREVIEW_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"]);
const TEXT_PREVIEW_EXTS = new Set([
  "txt",
  "md",
  "log",
  "json",
  "csv",
  "xml",
  "yaml",
  "yml",
  "ts",
  "tsx",
  "js",
  "jsx",
  "rs",
  "py",
  "css",
  "html",
  "ini",
  "toml",
  "env",
]);

export async function previewFileHandler(req, res) {
  const filePath = req.body?.path ? String(req.body.path) : "";
  if (!filePath || filePath.includes("..")) {
    throw new AppError("Valid file path is required.", 400);
  }
  if (!fs.existsSync(filePath)) {
    return res.json({ kind: "unavailable", content: "File no longer exists.", sizeBytes: 0 });
  }
  const st = await fs.promises.lstat(filePath);
  if (st.isSymbolicLink() || !st.isFile()) {
    return res.json({
      kind: "unavailable",
      content: "Only regular files can be previewed.",
      sizeBytes: 0,
    });
  }

  const ext = path.extname(filePath).slice(1).toLowerCase();
  if (IMAGE_PREVIEW_EXTS.has(ext) && st.size <= 4 * 1024 * 1024) {
    const buf = await fs.promises.readFile(filePath);
    const mime = ext === "svg" ? "image/svg+xml" : `image/${ext === "jpg" ? "jpeg" : ext}`;
    return res.json({
      kind: "image",
      content: `data:${mime};base64,${buf.toString("base64")}`,
      sizeBytes: st.size,
    });
  }

  if (TEXT_PREVIEW_EXTS.has(ext) || st.size <= 64 * 1024) {
    const handle = await fs.promises.open(filePath, "r");
    try {
      const readLen = Math.min(st.size, 32 * 1024);
      const buf = Buffer.alloc(readLen);
      await handle.read(buf, 0, readLen, 0);
      // Heuristic check for binary null bytes
      if (!buf.includes(0)) {
        return res.json({
          kind: "text",
          content: buf.toString("utf8"),
          sizeBytes: st.size,
        });
      }
    } finally {
      await handle.close();
    }
  }

  return res.json({
    kind: "binary",
    content: `Binary file (${ext || "unknown"} format) · ${st.size.toLocaleString()} bytes`,
    sizeBytes: st.size,
  });
}

function buildWinExplorerScript(resolvedPath, isDir) {
  const safePath = resolvedPath.replace(/'/g, "''");
  const folderPath = isDir ? resolvedPath : path.win32.dirname(resolvedPath);
  const rawLeaf = path.win32.basename(folderPath) || folderPath.replace(/\\$/, "");
  const safeLeaf = rawLeaf.replace(/'/g, "''");
  return `
$target = '${safePath}'
$wantLeaf = '${safeLeaf}'
$isDir = ${isDir ? "$true" : "$false"}
if ($isDir) {
  Start-Process explorer.exe -ArgumentList ('"' + $target + '"')
} else {
  Start-Process explorer.exe -ArgumentList ('/select,"' + $target + '"')
}
try {
  Add-Type -TypeDefinition '
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class VeloWinFocus {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);

  public static bool RaiseExplorer(string wantLeaf) {
    bool matched = false;
    EnumWindows((hwnd, lp) => {
      if (!IsWindowVisible(hwnd)) return true;
      var cls = new StringBuilder(128);
      GetClassName(hwnd, cls, 128);
      if (cls.ToString() != "CabinetWClass") return true;
      var ttl = new StringBuilder(512);
      GetWindowText(hwnd, ttl, 512);
      if (ttl.ToString().IndexOf(wantLeaf, StringComparison.OrdinalIgnoreCase) < 0) return true;

      AllowSetForegroundWindow(-1);
      IntPtr fg = GetForegroundWindow();
      uint pid;
      uint fgThread = GetWindowThreadProcessId(fg, out pid);
      uint curThread = GetCurrentThreadId();
      uint tgtThread = GetWindowThreadProcessId(hwnd, out pid);
      if (fgThread != 0 && fgThread != curThread) AttachThreadInput(fgThread, curThread, true);
      if (tgtThread != 0 && tgtThread != curThread) AttachThreadInput(tgtThread, curThread, true);
      ShowWindowAsync(hwnd, 9);
      SetWindowPos(hwnd, (IntPtr)(-1), 0, 0, 0, 0, 0x0001 | 0x0002);
      SetWindowPos(hwnd, (IntPtr)(-2), 0, 0, 0, 0, 0x0001 | 0x0002);
      BringWindowToTop(hwnd);
      SetForegroundWindow(hwnd);
      SwitchToThisWindow(hwnd, true);
      if (fgThread != 0 && fgThread != curThread) AttachThreadInput(fgThread, curThread, false);
      if (tgtThread != 0 && tgtThread != curThread) AttachThreadInput(tgtThread, curThread, false);
      matched = true;
      return false;
    }, IntPtr.Zero);
    return matched;
  }
}
' -ErrorAction SilentlyContinue
  for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Milliseconds 180
    if ([VeloWinFocus]::RaiseExplorer($wantLeaf)) { break }
  }
} catch {}
`;
}

export function revealInExplorerHandler(req, res) {
  const filePath = req.body?.path ? String(req.body.path) : "";
  if (!filePath || !path.isAbsolute(filePath) || filePath.includes("..")) {
    throw new AppError("Valid absolute path is required.", 400);
  }
  let resolved = path.win32.normalize(path.resolve(filePath));
  if (!fs.existsSync(resolved)) {
    const parent = path.dirname(resolved);
    if (parent && fs.existsSync(parent)) {
      resolved = path.win32.normalize(parent);
    } else {
      throw new AppError("Target path does not exist.", 404);
    }
  }

  if (process.platform === "win32" && process.env.NODE_ENV !== "test") {
    const isDir = fs.lstatSync(resolved).isDirectory();
    const psScript = buildWinExplorerScript(resolved, isDir);
    const encoded = Buffer.from(psScript, "utf16le").toString("base64");
    spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", encoded],
      { detached: true, stdio: "ignore" }
    ).unref();
  }
  res.json({ ok: true, openedPath: resolved });
}

export function openFileHandler(req, res) {
  const filePath = req.body?.path ? String(req.body.path) : "";
  if (!filePath || !path.isAbsolute(filePath) || filePath.includes("..")) {
    throw new AppError("Valid absolute path is required.", 400);
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new AppError("Target path does not exist.", 404);
  }
  if (process.platform === "win32") {
    spawn("cmd.exe", ["/c", "start", "", resolved], {
      detached: true,
      stdio: "ignore",
    }).unref();
  }
  res.json({ ok: true });
}
