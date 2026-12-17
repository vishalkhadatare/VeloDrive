import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { CleanupHistory } from "../src/models/CleanupHistory.js";
import { DuplicateGroup } from "../src/models/DuplicateGroup.js";
import { HashCache } from "../src/models/HashCache.js";
import { Scan } from "../src/models/Scan.js";
import { ScanFile } from "../src/models/ScanFile.js";
import { Setting } from "../src/models/Setting.js";
import { User } from "../src/models/User.js";
import { isProtectedPath, validateDeletablePath } from "../src/engine/safety.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/velodrive_test";
const TMP_BASE = fs.existsSync("D:\\toolchains\\tmp") ? "D:\\toolchains\\tmp" : undefined;

let app;
let sandboxDir;

describe("VeloDrive MERN Backend API & Filesystem Engine", () => {
  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    await connectDB(TEST_DB_URI);
    await Promise.all([
      Scan.deleteMany({}),
      DuplicateGroup.deleteMany({}),
      ScanFile.deleteMany({}),
      HashCache.deleteMany({}),
      CleanupHistory.deleteMany({}),
      Setting.deleteMany({}),
      User.deleteMany({}),
    ]);
    app = createApp();
    sandboxDir = TMP_BASE
      ? fs.mkdtempSync(path.join(TMP_BASE, "mern-test-"))
      : fs.mkdtempSync("mern-test-");
  });

  afterAll(async () => {
    try {
      if (sandboxDir) fs.rmSync(sandboxDir, { recursive: true, force: true });
    } catch {}
    try {
      await Promise.all([
        Scan.deleteMany({}),
        DuplicateGroup.deleteMany({}),
        ScanFile.deleteMany({}),
        HashCache.deleteMany({}),
        CleanupHistory.deleteMany({}),
        Setting.deleteMany({}),
      ]);
    } finally {
      await disconnectDB();
    }
  });

  it("reports healthy MongoDB connectivity and drive telemetry", async () => {
    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.mongoConnected).toBe(true);

    const drives = await request(app).get("/api/drives").expect(200);
    expect(Array.isArray(drives.body)).toBe(true);
    expect(drives.body.length).toBeGreaterThan(0);

    const defaults = await request(app).get("/api/default-locations").expect(200);
    expect(defaults.body.length).toBeGreaterThan(0);

    const permBad = await request(app).post("/api/permissions/check").send({ paths: "bad" }).expect(400);
    expect(permBad.body.error).toBeDefined();

    const permOk = await request(app)
      .post("/api/permissions/check")
      .send({ paths: [sandboxDir, path.join(sandboxDir, "missing")] })
      .expect(200);
    expect(permOk.body[0].readable).toBe(true);
    expect(permOk.body[1].readable).toBe(false);
  });

  it("persists and validates settings in MongoDB", async () => {
    const initial = await request(app).get("/api/settings").expect(200);
    expect(initial.body.theme).toBe("dark");

    await request(app)
      .put("/api/settings")
      .send({ settings: { maxConcurrency: 99 } })
      .expect(400);

    await request(app)
      .put("/api/settings")
      .send({ settings: { theme: "invalid" } })
      .expect(400);

    const updated = await request(app)
      .put("/api/settings")
      .send({ settings: { theme: "light", maxConcurrency: 6 } })
      .expect(200);
    expect(updated.body.theme).toBe("light");
    expect(updated.body.maxConcurrency).toBe(6);
  });

  it("enforces path traversal, driver, and OS safety rules", () => {
    expect(isProtectedPath("C:\\Windows\\System32\\drivers\\disk.sys")).toBe(true);
    expect(isProtectedPath("C:\\Drivers\\Realtek\\hd_audio.inf")).toBe(true);
    expect(isProtectedPath("D:\\Games\\Mod\\nvapi64.dll")).toBe(true);
    expect(() => validateDeletablePath("C:\\Windows\\notepad.exe")).toThrow();
    expect(() => validateDeletablePath("C:\\temp\\..\\Windows\\notepad.exe")).toThrow();
    expect(() => validateDeletablePath("relative\\file.txt")).toThrow();
  });

  it("scans files, detects duplicates while excluding drivers, deletes safely, and prunes MongoDB", async () => {
    const userDir = path.join(sandboxDir, "user");
    const drvDir = path.join(sandboxDir, "drivers");
    fs.mkdirSync(userDir, { recursive: true });
    fs.mkdirSync(drvDir, { recursive: true });

    const userBuf = Buffer.alloc(4096, 0x42);
    const keepFile = path.join(userDir, "doc_orig.txt");
    const dup1 = path.join(userDir, "doc_copy1.txt");
    const dup2 = path.join(userDir, "doc_copy2.txt");
    fs.writeFileSync(keepFile, userBuf);
    fs.writeFileSync(dup1, userBuf);
    fs.writeFileSync(dup2, userBuf);
    fs.utimesSync(keepFile, 1_700_000_000, 1_700_000_000);
    fs.utimesSync(dup1, 1_700_000_100, 1_700_000_100);
    fs.utimesSync(dup2, 1_700_000_200, 1_700_000_200);

    const drvBuf = Buffer.alloc(4096, 0x55);
    const sys1 = path.join(drvDir, "net_a.sys");
    const sys2 = path.join(drvDir, "net_b.sys");
    fs.writeFileSync(sys1, drvBuf);
    fs.writeFileSync(sys2, drvBuf);

    await request(app).post("/api/scans/custom").send({ config: { targets: [] } }).expect(400);

    const startRes = await request(app)
      .post("/api/scans/custom")
      .send({
        config: {
          targets: [sandboxDir],
          categories: [],
          minFileSizeBytes: 0,
          largeFileThresholdBytes: 1024 * 1024,
          oldFileDaysThreshold: 0,
          minDuplicateSizeBytes: 100,
          exclusions: [],
          maxConcurrency: 2,
          computeDuplicates: true,
        },
      })
      .expect(202);

    const { scanId } = startRes.body;
    expect(scanId).toBeTruthy();

    let payload = null;
    for (let i = 0; i < 40; i++) {
      const latest = await request(app).get(`/api/scans/${scanId}`);
      if (latest.status === 200 && latest.body?.summary?.status === "completed") {
        payload = latest.body;
        break;
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    expect(payload).not.toBeNull();
    expect(payload.duplicateGroups).toHaveLength(1);
    expect(payload.duplicateGroups[0].copyCount).toBe(3);

    const folderRes = await request(app)
      .get("/api/folders")
      .query({ path: userDir, scanId })
      .expect(200);
    expect(folderRes.body.files).toHaveLength(3);

    // Reject empty delete request
    await request(app).post("/api/files/delete").send({ paths: [] }).expect(400);

    // Delete 2 surplus duplicates permanently + test protected file blocked
    const delRes = await request(app)
      .post("/api/files/delete")
      .send({
        request: {
          paths: [dup1, dup2, sys1],
          permanent: true,
          source: "duplicate-finder",
        },
      })
      .expect(200);

    expect(delRes.body.succeededCount).toBe(2);
    expect(delRes.body.failedCount).toBe(1);
    expect(fs.existsSync(keepFile)).toBe(true);
    expect(fs.existsSync(dup1)).toBe(false);
    expect(fs.existsSync(dup2)).toBe(false);
    expect(fs.existsSync(sys1)).toBe(true);

    // Verify MongoDB pruned resolved duplicate group
    const after = await request(app).get(`/api/scans/${scanId}`).expect(200);
    expect(after.body.duplicateGroups).toHaveLength(0);
    expect(after.body.summary.duplicateFilesCount).toBe(0);

    const cleanupHist = await request(app).get("/api/cleanup-history").expect(200);
    expect(cleanupHist.body.length).toBeGreaterThanOrEqual(1);

    await request(app).delete(`/api/scans/${scanId}`).expect(200);
    await request(app).get(`/api/scans/${scanId}`).expect(404);
  });

  it("registers, signs in, authenticates bootstrap, and updates full profile details", async () => {
    const signupRes = await request(app)
      .post("/api/auth/signup")
      .send({
        fullName: "Vishal Tester",
        username: "vishal_test",
        email: "vishal.test@example.com",
        phone: "+91 99999 00001",
        accountRole: "Developer",
        location: "Pune",
        bio: "Workstation D: NVMe",
        password: "secret123",
      })
      .expect(201);

    expect(signupRes.body.token).toBeTruthy();
    expect(signupRes.body.user.fullName).toBe("Vishal Tester");
    expect(signupRes.body.user.username).toBe("vishal_test");
    expect(signupRes.body.user.accountRole).toBe("Developer");
    expect(signupRes.body.user.location).toBe("Pune");

    // Duplicate email rejected cleanly
    await request(app)
      .post("/api/auth/signup")
      .send({
        fullName: "Other User",
        username: "other_user",
        email: "vishal.test@example.com",
        password: "secret123",
      })
      .expect(409);

    const signinRes = await request(app)
      .post("/api/auth/signin")
      .send({ identifier: "vishal_test", password: "secret123" })
      .expect(200);
    expect(signinRes.body.token).toBeTruthy();

    const bootRes = await request(app)
      .get("/api/bootstrap")
      .set("Authorization", `Bearer ${signinRes.body.token}`)
      .expect(200);
    expect(bootRes.body.user.email).toBe("vishal.test@example.com");

    const updateRes = await request(app)
      .put("/api/auth/profile")
      .set("Authorization", `Bearer ${signinRes.body.token}`)
      .send({ location: "Mumbai", bio: "Updated bio" })
      .expect(200);
    expect(updateRes.body.user.location).toBe("Mumbai");
    expect(updateRes.body.user.bio).toBe("Updated bio");
  });

  it("quick scan traverses every accessible subfolder including node_modules and .gradle", async () => {
    const quickRoot = path.join(sandboxDir, "quick_full");
    const nmDir = path.join(quickRoot, "node_modules", "pkg");
    const gradleDir = path.join(quickRoot, ".gradle");
    fs.mkdirSync(nmDir, { recursive: true });
    fs.mkdirSync(gradleDir, { recursive: true });
    fs.writeFileSync(path.join(quickRoot, "root.txt"), "abc");
    fs.writeFileSync(path.join(nmDir, "index.js"), "console.log(1);");
    fs.writeFileSync(path.join(gradleDir, "build.bin"), "binary");

    const startRes = await request(app)
      .post("/api/scans/quick")
      .send({
        config: {
          targets: [quickRoot],
          exclusions: [],
          maxConcurrency: 4,
          largeFileThresholdBytes: 1024 * 1024,
          minDuplicateSizeBytes: 1024,
        },
      })
      .expect(202);

    let payload = null;
    for (let i = 0; i < 40; i++) {
      const res = await request(app).get(`/api/scans/${startRes.body.scanId}`);
      if (res.status === 200 && res.body?.summary?.status === "completed") {
        payload = res.body;
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(payload).toBeTruthy();
    expect(payload.summary.filesScanned).toBe(3);
    expect(payload.summary.skippedFilesCount).toBe(0);

    await request(app).delete(`/api/scans/${startRes.body.scanId}`).expect(200);
  });

  it("validates and resolves exact or parent folder paths on /api/files/reveal", async () => {
    const revFile = path.join(sandboxDir, "reveal_me.txt");
    fs.writeFileSync(revFile, "hello");

    const okRes = await request(app)
      .post("/api/files/reveal")
      .send({ path: revFile })
      .expect(200);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.openedPath.toLowerCase()).toBe(path.resolve(revFile).toLowerCase());

    const fallbackRes = await request(app)
      .post("/api/files/reveal")
      .send({ path: path.join(sandboxDir, "deleted_file.txt") })
      .expect(200);
    expect(fallbackRes.body.openedPath.toLowerCase()).toBe(path.resolve(sandboxDir).toLowerCase());

    await request(app)
      .post("/api/files/reveal")
      .send({ path: `${sandboxDir}\\..\\bad.txt` })
      .expect(400);
  });

  it("isolates scan history and cleanup history strictly per authenticated account", async () => {
    const userADir = path.join(sandboxDir, "acct_a");
    const userBDir = path.join(sandboxDir, "acct_b");
    fs.mkdirSync(userADir, { recursive: true });
    fs.mkdirSync(userBDir, { recursive: true });
    const fileA = path.join(userADir, "alpha.txt");
    const fileB1 = path.join(userBDir, "beta1.txt");
    const fileB2 = path.join(userBDir, "beta2.txt");
    fs.writeFileSync(fileA, "user A content");
    fs.writeFileSync(fileB1, "user B content 1");
    fs.writeFileSync(fileB2, "user B content 2");

    const signupA = await request(app)
      .post("/api/auth/signup")
      .send({
        fullName: "Account Alpha",
        username: "acct_alpha_iso",
        email: "alpha.iso@example.com",
        password: "password123",
      })
      .expect(201);
    const tokenA = signupA.body.token;

    const signupB = await request(app)
      .post("/api/auth/signup")
      .send({
        fullName: "Account Beta",
        username: "acct_beta_iso",
        email: "beta.iso@example.com",
        password: "password123",
      })
      .expect(201);
    const tokenB = signupB.body.token;

    const scanARes = await request(app)
      .post("/api/scans/quick")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        config: {
          targets: [userADir],
          exclusions: [],
          maxConcurrency: 2,
          largeFileThresholdBytes: 1024 * 1024,
          minDuplicateSizeBytes: 1024,
        },
      })
      .expect(202);
    const scanIdA = scanARes.body.scanId;

    const scanBRes = await request(app)
      .post("/api/scans/quick")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        config: {
          targets: [userBDir],
          exclusions: [],
          maxConcurrency: 2,
          largeFileThresholdBytes: 1024 * 1024,
          minDuplicateSizeBytes: 1024,
        },
      })
      .expect(202);
    const scanIdB = scanBRes.body.scanId;

    const waitUntilDone = async (scanId, token) => {
      for (let i = 0; i < 40; i++) {
        const res = await request(app)
          .get(`/api/scans/${scanId}`)
          .set("Authorization", `Bearer ${token}`);
        if (res.status === 200 && res.body?.summary?.status === "completed") {
          return res.body;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      return null;
    };

    const payloadA = await waitUntilDone(scanIdA, tokenA);
    const payloadB = await waitUntilDone(scanIdB, tokenB);
    expect(payloadA).toBeTruthy();
    expect(payloadB).toBeTruthy();

    await request(app)
      .post("/api/files/delete")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ paths: [fileA], permanent: true, source: "iso-test-a" })
      .expect(200);

    await request(app)
      .post("/api/files/delete")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ paths: [fileB1], permanent: true, source: "iso-test-b" })
      .expect(200);

    const histA = await request(app)
      .get("/api/scans")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(histA.body.map((s) => s.scanId)).toEqual([scanIdA]);

    const histB = await request(app)
      .get("/api/scans")
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(histB.body.map((s) => s.scanId)).toEqual([scanIdB]);

    const cleanHistA = await request(app)
      .get("/api/cleanup-history")
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    expect(cleanHistA.body.length).toBe(1);
    expect(cleanHistA.body[0].source).toBe("iso-test-a");

    const cleanHistB = await request(app)
      .get("/api/cleanup-history")
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
    expect(cleanHistB.body.length).toBe(1);
    expect(cleanHistB.body[0].source).toBe("iso-test-b");

    // Cross-account snapshot access and deletion must be blocked (404)
    await request(app)
      .get(`/api/scans/${scanIdA}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(404);
    await request(app)
      .delete(`/api/scans/${scanIdA}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(404);

    // Owner deletion still succeeds cleanly
    await request(app)
      .delete(`/api/scans/${scanIdA}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .expect(200);
    await request(app)
      .delete(`/api/scans/${scanIdB}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .expect(200);
  });
});
