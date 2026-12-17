<div align="center">

<img src="docs/velodrive-logo.svg" width="96" height="96" alt="VeloDrive Intelligent Disk Engine Logo" />

# VeloDrive — Intelligent Disk Engine (MERN Stack)

### Full-Stack PC Storage Analyzer, Duplicate Finder & Safe Disk Cleaner built with MongoDB, Express.js, React.js & Node.js

[![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![React.js](https://img.shields.io/badge/React_18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)](https://tailwindcss.com/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=FFD62E)](https://vite.dev/)

[![GitHub Repo](https://img.shields.io/badge/GitHub-vishalkhadatare%2FVeloDrive-181717?style=flat-square&logo=github)](https://github.com/vishalkhadatare/VeloDrive)
[![Download Desktop Installer](https://img.shields.io/badge/Optional_Windows_Installer-StorageX__1.0.0__x64--setup.exe-0078D4?style=flat-square&logo=windows11&logoColor=white)](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX_1.0.0_x64-setup.exe)
[![Download Portable](https://img.shields.io/badge/Portable_App-StorageX.exe-34A853?style=flat-square&logo=windows&logoColor=white)](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX.exe)

</div>

---

## Problem Statement & Project Overview

Personal laptops and developer workstations accumulate gigabytes of hidden duplicate media, forgotten archives, large installers, and stale temporary files across local volumes (`C:\`, `D:\`, etc.). Users often avoid cleaning storage out of fear of accidentally deleting Windows system components, hardware drivers, or critical application runtimes.

**VeloDrive (MERN Stack Edition)** solves this by providing a real, full-stack local disk telemetry and safe cleanup platform powered by **Node.js + Express.js + MongoDB + React.js**:
- Scans local drives or user-selected directories concurrently with real-time **Server-Sent Events (SSE)** progress streaming and live **Pause / Resume / Cancel** control.
- Identifies exact byte-for-byte duplicate files using a **3-Stage Adaptive Content Hash Sieve** (`Size Bucketing` -> `4 KB Head Read` -> `Head + Mid + Tail Sample` -> `Full Streaming SHA-256`) backed by MongoDB hash caching.
- Strictly excludes **Windows OS directories, hardware drivers (`.sys`, `.inf`, `.dll`, `.cat`, `DriverStore`, `AMD`, `NVIDIA`, `Intel`), and developer toolchains**, while always preserving one verified original copy per duplicate group.
- Persists scan telemetry, duplicate groups, cleanup history, and user preferences in **MongoDB** via Mongoose schemas.

---

## Why VeloDrive? Comparison vs. Previous Tools

How **VeloDrive** improves on well-known legacy disk analyzers and cleaners (**WinDirStat**, **WizTree**, **CCleaner**, **Duplicate Cleaner**, and **Windows Storage Sense**):

<table>
  <thead>
    <tr>
      <th>Capability / Improvement</th>
      <th><img src="https://img.shields.io/badge/VeloDrive-Ours-4285F4?style=flat-square" alt="VeloDrive" /></th>
      <th><img src="https://img.shields.io/badge/WinDirStat-Legacy-64748B?style=flat-square" alt="WinDirStat" /></th>
      <th><img src="https://img.shields.io/badge/WizTree-Proprietary-475569?style=flat-square" alt="WizTree" /></th>
      <th><img src="https://img.shields.io/badge/CCleaner-Bloatware-EA4335?style=flat-square" alt="CCleaner" /></th>
      <th><img src="https://img.shields.io/badge/Duplicate_Cleaner-Paid_Pro-FBBC05?style=flat-square" alt="Duplicate Cleaner" /></th>
      <th><img src="https://img.shields.io/badge/Windows_Storage_Sense-Basic-334155?style=flat-square" alt="Windows Storage Sense" /></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Live Dynamic Multi-Drive Detection (1, 2, or N Drives + Exact Space)</strong></td>
      <td><img src="https://img.shields.io/badge/Pre--Scan_Live_Verify-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Manual_Pick-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Dropdown_Only-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/No_Drive_Preview-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Manual_Folders-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/C%3A_Focused-EA4335?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>Scan Architecture &amp; Live Pause / Resume / Cancel Telemetry</strong></td>
      <td><img src="https://img.shields.io/badge/Worker_Pool_%2B_SSE-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Slow_Single_Pass-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/MFT_Admin_Only-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/No_Folder_Index-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/UI_Can_Stall-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Background_Opaque-EA4335?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>3-Stage Adaptive SHA-256 Duplicate Sieve + Hash Cache</strong></td>
      <td><img src="https://img.shields.io/badge/MongoDB_Cached_Sieve-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/None-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/None-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Basic_Slow_Hash-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Pro_Paywall-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/None-EA4335?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>Strict OS &amp; Hardware Driver Protection (<code>.sys</code>, <code>.inf</code>, <code>.dll</code>, <code>DriverStore</code>)</strong></td>
      <td><img src="https://img.shields.io/badge/Always_Excluded-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Manual_Caution-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Raw_Delete_Risk-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Registry_Risk-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Basic_Folder_Skip-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/OS_Managed-34A853?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>Dedicated <code>/snapshot</code> Route with Interactive Graphs &amp; Delete Report</strong></td>
      <td><img src="https://img.shields.io/badge/Recharts_%2B_Audit-4285F4?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/No_History_Graphs-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/CSV_Export_Only-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Summary_Only-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Flat_Table_Only-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/No_Graphs-EA4335?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>One-Click Exact Laptop Folder Reveal (<code>explorer.exe /select</code>)</strong></td>
      <td><img src="https://img.shields.io/badge/Direct_Highlight-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Supported-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Supported-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Limited-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Supported-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/No_File_List-EA4335?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>Full-Stack MERN Auth, User Profile &amp; Cloud/Local MongoDB History</strong></td>
      <td><img src="https://img.shields.io/badge/Sign_In_%2B_Profile-4285F4?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/None-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/None-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Upsell_Nagware-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/None-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/No_Audit_DB-EA4335?style=flat-square" /></td>
    </tr>
    <tr>
      <td><strong>Ad-Free Open Architecture &amp; Recycle Bin First Safety</strong></td>
      <td><img src="https://img.shields.io/badge/100%25_Free_%26_Clean-34A853?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Free_Dated_UI-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Commercial_License-FBBC05?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Ads_%26_Bundlers-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Paid_Pro_Only-EA4335?style=flat-square" /></td>
      <td><img src="https://img.shields.io/badge/Minimal_Control-FBBC05?style=flat-square" /></td>
    </tr>
  </tbody>
</table>

### Key Improvements Over Previous Tools
- **Pre-Scan Dynamic Drive Discovery (`1` to `N` Drives):** Unlike legacy tools that assume fixed drive letters or give no pre-scan storage breakdown, VeloDrive inspects every attached local drive (`A:\`–`Z:\`), displays exact total, used, and free capacity, and waits for explicit user authorization before scanning.
- **Zero-Freeze Worker Scanning + Smooth Progress:** Moves filesystem traversal into a dedicated Node.js Worker Thread with real byte-proportional telemetry over Server-Sent Events (`/api/scans/events`) and working Pause / Resume / Stop controls—avoiding the single-threaded UI freezes seen in **WinDirStat** and **Duplicate Cleaner**.
- **Dedicated `/snapshot` Graph Report & Cleanup Center:** Keeps the scanner screen cleanly idle (`Ready`) and opens completed or historical scans on a separate `/snapshot` route with interactive **Recharts** bar graphs and exact recommendations of duplicates, large files, temp clutter, and old files needing deletion.
- **Safety Built Into Every Layer:** Unlike aggressive cleaners such as **CCleaner** or raw delete tools, VeloDrive blocks Windows OS directories, drivers (`DriverStore`, `.sys`, `.inf`, `.dll`), and developer toolchains from duplicate cleanup, always preserves one original copy, and defaults to **Windows Recycle Bin** deletion.

---

## Features & User Workflows

1. **Dashboard & Real-Time Quick Scan:** Displays live drive capacity (`used` / `free` across volumes), an animated circular progress gauge (`Pause` / `Resume` / `Stop`), file category charts, and largest directories.
2. **Permission Check & Custom Deep Scan:** Lets users inspect folder read/write accessibility, browse server folders interactively, choose file categories, set large/old file thresholds, and add folder exclusions.
3. **Safe Duplicate Finder & One-Click Delete All:** Automatically filters out drivers and Windows OS components, counts safe surplus copies, lets users click **Delete All Duplicates** (or **Safe Auto-Select**), previews affected paths in a confirmation modal, and deletes safely via **Windows Recycle Bin** or double-confirmed **Permanent Deletion**.
4. **Large Files & Old/Unused Files Explorer:** Filterable, sortable, searchable tables with instant file preview (`text`, `image`, `binary` metadata) and "Open Folder Location".
5. **Storage Analyzer & Cleanup Center:** Interactive directory size drill-down + unified review workspace across duplicates, large files, old files, temporary files, and Recycle Bin management.
6. **Scan & Cleanup History + Settings:** Full audit trail stored in MongoDB, plus persistent Light / Obsidian Dark theme, concurrency limits, and confirmation toggles.

---

## Application Architecture

```mermaid
flowchart TB
    subgraph CLIENT["Frontend · React 18 + TypeScript + Vite + Zustand (Port 5173)"]
        UI["Pages: Dashboard · Quick Scan · Deep Scan · Duplicate Finder\nLarge Files · Old Files · Storage Analyzer · Cleanup Center · Settings"]
        STORE["Zustand State Store (useStorageStore.ts)\n+ Safe Duplicate Filter (duplicateSafety.ts)"]
        API["REST Fetch Client & SSE EventSource Multiplexer (src/lib/tauri.ts)"]
        UI --> STORE --> API
    end

    subgraph SERVER["Backend · Node.js + Express.js REST API & SSE (Port 5000)"]
        ROUTES["routes/api.js -> scanController · systemController · cleanupController\nValidation & Global Error Middleware (errorHandler.js)"]
        SCAN["engine/scanner.js\nAsync Concurrency Pool + Pause/Cancel + Folder Aggregation"]
        HASH["engine/hasher.js\n3-Stage SHA-256 Sieve (4KB Head -> Partial -> Full Stream)"]
        SAFE["engine/safety.js\nOS, Driver (.sys/.inf/.dll) & Path Traversal Guard"]
        DEL["engine/deleter.js\nBatch Recycle Bin (VisualBasic) / Unlink + DB Pruning"]
        ROUTES --> SCAN & DEL
        SCAN --> HASH & SAFE
        DEL --> SAFE
    end

    subgraph DB["MongoDB + Mongoose (mongodb://127.0.0.1:27017/velodrive)"]
        M1["Scan (Summary, Categories, DriveStats, LargestFolders)"]
        M2["DuplicateGroup (Indexed hash groups & file paths)"]
        M3["ScanFile (Large, Old & Temporary file records)"]
        M4["HashCache (Path + Size + ModifiedAt -> SHA-256)"]
        M5["CleanupHistory & Setting"]
    end

    API -- "HTTP JSON + SSE (/api/scans/events)" --> ROUTES
    SCAN & HASH & DEL & ROUTES --> M1 & M2 & M3 & M4 & M5

    style CLIENT fill:#0F172A,stroke:#61DAFB,color:#F8FAFC
    style SERVER fill:#1E293B,stroke:#339933,color:#F8FAFC
    style DB fill:#121722,stroke:#47A248,color:#F8FAFC
```

### REST API Endpoints Overview
- `GET /api/health`, `GET /api/bootstrap` — MongoDB health + single-request initial config, detected drives, and active session user hydration
- `POST /api/auth/signup`, `POST /api/auth/signin`, `GET /api/auth/me`, `PUT /api/auth/profile` — Salted `scrypt` authentication, HMAC bearer sessions, and MongoDB-backed user profile management
- `GET /api/drives`, `GET /api/default-locations`, `POST /api/permissions/check` — Live multi-drive discovery (`1`–`N` drives) & folder permission telemetry
- `POST /api/scans/quick`, `POST /api/scans/deep`, `POST /api/scans/custom` — Asynchronous worker-thread filesystem scans (`202 Accepted`)
- `POST /api/scans/:scanId/pause|resume|cancel` — Live scan playback controls
- `GET /api/scans/events` — Server-Sent Events (`scan-progress`, `scan-complete`, `scan-failed`)
- `GET /api/scans`, `GET /api/scans/latest`, `GET /api/scans/:scanId`, `DELETE /api/scans/:scanId` — MongoDB scan history & `/snapshot` report CRUD
- `GET /api/folders?path=...&scanId=...` — Live directory browser + indexed folder size lookup
- `POST /api/files/preview`, `POST /api/files/reveal`, `POST /api/files/open`, `POST /api/files/delete` — File preview, Windows Explorer exact folder highlight, and safe Recycle Bin / permanent deletion
- `GET /api/cleanup-history`, `GET /api/settings`, `PUT /api/settings` — Cleanup audit log & settings persistence

---

## Setup, Installation & Running Instructions

### Prerequisites
- **Node.js** `v20+` (verified on `v25.6.1`) and **npm**
- **MongoDB** running locally (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas URI

### 1. Clone & Configure Environment
```bash
git clone https://github.com/vishalkhadatare/VeloDrive.git
cd VeloDrive
```
Copy `server/.env.example` to `server/.env` (already pre-configured for local MongoDB):
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/velodrive
CLIENT_ORIGIN=http://localhost:5173
NODE_ENV=development
```

### 2. Install Dependencies (Frontend + Backend)
```bash
npm install
cd server && npm install && cd ..
```

### 3. Run in Development Mode (Concurrent Express API + Vite React UI)
```bash
npm run dev
```
- **React Frontend:** `http://localhost:5173` (proxies `/api/*` requests to `http://127.0.0.1:5000`)
- **Express Backend API:** `http://127.0.0.1:5000/api/health`

### 4. Build & Run in Production Mode (Single Express Server)
```bash
npm run build
npm start
```
Serves both the compiled React production bundle (`dist/`) and `/api/*` routes at `http://127.0.0.1:5000`.

### 5. Run Full Automated Test Suite
```bash
npx tsc --noEmit
npm test
```
Runs:
- **Frontend UI & Safety Tests (Vitest + React Testing Library):** `src/__tests__/app.test.tsx`, `src/__tests__/scanActions.test.ts`, `src/__tests__/duplicateSafety.test.ts`
- **Backend API, MongoDB & Filesystem Integration Tests (Vitest + Supertest):** `server/tests/api.test.js` against `velodrive_test` database and temporary isolated sandboxes.

---

## Known Limitations
- **Local Host Filesystem Scope:** Because the Express backend reads the filesystem of the machine where the Node.js server runs, VeloDrive is designed for local or self-hosted single-PC execution rather than multi-tenant cloud browser sandboxes.
- **Recycle Bin Platform Scope:** Sending files to the Recycle Bin uses Windows Shell integration (`Microsoft.VisualBasic.FileIO.FileSystem` via PowerShell); on macOS/Linux hosts, only Permanent Deletion (`fs.promises.unlink`) is enabled.
- **Windows Recycle Bin Stats Latency:** Querying `Shell.Application` for Recycle Bin totals can take ~0.5–1.5s if the user's Recycle Bin holds tens of thousands of items.
- **OS Protected Folders:** Folders requiring SYSTEM/Administrator elevation (such as `System Volume Information`) are intentionally skipped and logged cleanly as permission notices rather than bypassing OS ACLs.

---

## AI Development Experience (Code0 VS Code Extension)

> **Action Required Before Submission:** Install & run [**Code0 (`frigga.code0`)**](https://marketplace.visualstudio.com/items?itemName=frigga.code0) inside VS Code against this codebase so you can independently review, verify, and replace the draft checklist below with your actual Code0 session notes before submitting to Frigga Cloud Labs.

1. **Architecture & Express/MongoDB API Mapping:** Review `server/src/routes/api.js` and `server/src/controllers/` with Code0 in VS Code to document how IPC calls were refactored into REST + SSE endpoints and verified with `server/tests/api.test.js`.
2. **Mongoose Schema & Post-Delete Pruning:** Inspect `server/src/models/` (`Scan.js`, `DuplicateGroup.js`, `HashCache.js`) and `pruneDeletedPathsFromMongo` in `server/src/engine/deleter.js` via Code0 and verify duplicate count updates after deletion.
3. **3-Stage Duplicate Sieve & Safety Validation:** Use Code0 to inspect `server/src/engine/hasher.js` and `server/src/engine/safety.js` (path traversal blocking, driver exclusions) and confirm unit test coverage.
4. **React SSE Stream & Folder Picker Modal:** Walk through `src/lib/tauri.ts`, `src/components/modals/FolderPickerModal.tsx`, and `src/App.tsx` with Code0 to verify live scan updates and clean error handling.
