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
- `GET /api/health` — MongoDB connection health & uptime check
- `GET /api/drives`, `GET /api/default-locations`, `POST /api/permissions/check` — Drive & folder permission telemetry
- `POST /api/scans/quick`, `POST /api/scans/deep`, `POST /api/scans/custom` — Asynchronous filesystem scan triggers (`202 Accepted`)
- `POST /api/scans/:scanId/pause|resume|cancel` — Live scan playback controls
- `GET /api/scans/events` — Server-Sent Events (`scan-progress`, `scan-complete`, `scan-failed`)
- `GET /api/scans`, `GET /api/scans/latest`, `GET /api/scans/:scanId`, `DELETE /api/scans/:scanId` — MongoDB scan history CRUD
- `GET /api/folders?path=...&scanId=...` — Live directory browser + indexed folder size lookup
- `POST /api/files/preview`, `POST /api/files/reveal`, `POST /api/files/delete` — File preview, Explorer reveal, and safe Recycle Bin / permanent deletion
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
