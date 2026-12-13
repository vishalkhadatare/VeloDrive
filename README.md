<div align="center">

<img src="docs/velodrive-logo.svg" width="96" height="96" alt="VeloDrive Intelligent Disk Engine Logo" />

# VeloDrive — Intelligent Disk Engine

### Ultra-Fast Windows Storage Analyzer, Safe Duplicate Remover & Disk Cleaner

[![Download Windows Installer](https://img.shields.io/badge/Download_Installer-StorageX__1.0.0__x64--setup.exe-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX_1.0.0_x64-setup.exe)
[![Download Portable App](https://img.shields.io/badge/Download_Portable-StorageX.exe-34A853?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX.exe)

[![GitHub Repo](https://img.shields.io/badge/GitHub-vishalkhadatare%2FVeloDrive-181717?style=flat-square&logo=github)](https://github.com/vishalkhadatare/VeloDrive)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20(x64)-0078D6?style=flat-square&logo=windows)](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX_1.0.0_x64-setup.exe)
[![Engine](https://img.shields.io/badge/Scan%20Speed-762K%20files%20in%2019.2s-EA4335?style=flat-square&logo=speedtest&logoColor=white)](#-performance--algorithms)
[![Safety](https://img.shields.io/badge/Safety-OS%20%26%20Driver%20Protected-34A853?style=flat-square&logo=shield&logoColor=white)](#-safety--driver-protection)

> **Click [Download Windows Installer](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX_1.0.0_x64-setup.exe) above to immediately download `StorageX_1.0.0_x64-setup.exe` directly to your PC**, or grab the standalone **[Portable Executable](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX.exe)**.

</div>

---

## Technology Stack

<div align="center">

[![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=F74C00)](https://www.rust-lang.org/)
[![Tauri 2](https://img.shields.io/badge/Tauri_2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![React 18](https://img.shields.io/badge/React_18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)](https://tailwindcss.com/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=FFD62E)](https://vite.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![BLAKE3](https://img.shields.io/badge/BLAKE3_Hashing-4285F4?style=for-the-badge&logo=lightning&logoColor=white)](https://github.com/BLAKE3-team/BLAKE3)

</div>

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Desktop Shell** | Tauri 2 + WebView2 | Native lightweight Windows desktop runtime |
| **Core Scan Engine** | Rust + Win32 `FindFirstFileExW` + Rayon | Zero-barrier work-stealing parallel NTFS traversal |
| **Duplicate Hashing** | BLAKE3 + 3-Stage Adaptive Sieve | 4 KB head check -> mid/tail sample -> full SIMD verification |
| **Local Persistence** | SQLite (WAL mode) | Stores scan history, drive telemetry, and hash cache locally |
| **Frontend UI** | React 18, TypeScript, Tailwind CSS, Zustand | 4-color fluid glassmorphism UI (Light & Obsidian Dark modes) |
| **Data Visualization** | Recharts & Custom 48-Tick SVG Gauge | Real-time scan telemetry, drive usage bars, and category breakdowns |

---

## Architecture

```mermaid
flowchart TB
    subgraph UI["Frontend · React 18 + TypeScript + Zustand"]
        D["Dashboard & Quick Scan Hero\n(10px 4-Color Progress Ring)"]
        DF["Duplicate Finder\n(Show Safe Duplicates & Delete All)"]
        LF["Large & Unused Files Explorer"]
        SA["Storage Analyzer & Cleanup Center"]
        DM["Confirmation Modal\n(Recycle Bin / Permanent Delete)"]
    end

    subgraph IPC["Tauri 2 Asynchronous IPC Bridge"]
        CMD["commands.rs\n(Live Scan Events + Pause/Stop + Async Delete)"]
    end

    subgraph ENGINE["Rust Filesystem & Security Engine"]
        SCAN["scanner.rs\nWin32 FindFirstFileExW (FindExInfoBasic + LARGE_FETCH)\nWork-Stealing rayon::scope Traversal"]
        HASH["hasher.rs\n3-Stage BLAKE3 Sieve\n1) Size Bucket  2) 4KB Head  3) Full SIMD Hash"]
        SAFE["safety.rs\nOS, Driver (.sys/.inf/.dll/.cat) & Toolchain Guard\nPath Traversal & Reparse-Point Blocking"]
        DEL["deleter.rs\nChunked trash::delete_all & fs::remove_file"]
        DB["db.rs · SQLite WAL\nLocal Hash Cache & Post-Delete Pruning"]
    end

    D & DF & LF & SA --> CMD
    DF --> DM --> CMD
    CMD --> SCAN
    SCAN --> HASH
    SCAN --> SAFE
    HASH --> DB
    CMD --> DEL
    DEL --> SAFE
    DEL --> DB

    style UI fill:#0F172A,stroke:#4285F4,color:#F8FAFC
    style IPC fill:#1E293B,stroke:#FBBC05,color:#F8FAFC
    style ENGINE fill:#121722,stroke:#34A853,color:#F8FAFC
```

---

## Performance & Algorithms

- **Win32 Large-Fetch Directory Enumeration:** Calls `FindFirstFileExW` with `FindExInfoBasic` and `FIND_FIRST_EX_LARGE_FETCH`, reading file size, attributes, reparse points, and NTFS timestamps directly from kernel directory buffers (eliminating redundant per-file `symlink_metadata` syscalls).
- **Zero-Barrier `rayon::scope` Work Stealing:** Every subdirectory spawns onto the bounded worker pool immediately, preventing thread starvation on deep directory trees.
- **3-Stage Adaptive BLAKE3 Sieve:**
  1. Exact file size bucketing (`len >= 2`) + instant hit resolution from SQLite `hash_cache`.
  2. Ultra-fast **4 KB head-only read** using stack buffers (eliminates >90% of false same-size candidates in a single read with zero seeks).
  3. **Mid + Tail probe** for larger collisions, followed by parallel full BLAKE3 hashing reusing one `256 KB` buffer per thread.
- **Observed Benchmark (C:\\ + D:\\ Live Scan):** Scanned **762,592 files** (**137,669 folders**, **173.52 GB**) with full BLAKE3 duplicate verification in **`19.21s`**.

---

## Safety & Driver Protection

- **Automatic Windows & Driver Exclusion:** Hardware drivers (`.sys`, `.drv`, `.inf`, `.cat`, `.pnf`, `.dll`, `.ocx`, `.cpl`, `.mui`, `.efi`, `.msc`), `DriverStore`, `AMD`, `NVIDIA`, `Intel`, OS directories (`C:\Windows`, `Program Files`, `WinSxS`, `ProgramData`, `AppData\Local\Microsoft`), and dev toolchains are strictly filtered out of duplicate counting and protected against deletion.
- **Always Keeps Original Copy:** Safe Auto-Select and **Delete All Duplicates** always retain the earliest verified copy in every duplicate group.
- **Recycle Bin by Default:** Moves deleted files to the Windows Recycle Bin using chunked `trash::delete_all`, with an explicit double-confirmed **Permanent Deletion** option when immediate disk reclamation is desired.
- **Local-First Privacy:** All scans, hashes, and cleanup history stay offline in SQLite on your machine.

---

## Direct Download & Installation

1. **Installer (Recommended):** Download [**StorageX_1.0.0_x64-setup.exe**](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX_1.0.0_x64-setup.exe) (~2 MB) and run the wizard.
2. **Portable Executable:** Download [**StorageX.exe**](https://github.com/vishalkhadatare/VeloDrive/raw/main/release/StorageX.exe) (~5 MB) and run directly with no installation required.

---

## Build From Source

### Prerequisites
- Node.js 20+ & npm
- Rust toolchain (`stable-x86_64-pc-windows-gnu` or MSVC)
- Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11)

### Run Tests & Development Build
```bash
# Install frontend dependencies
npm install

# Run frontend unit tests & typecheck
npx tsc --noEmit
npm test

# Run Rust filesystem & safety engine integration tests
cd src-tauri
cargo test --test engine_tests

# Build desktop release binary
cd ..
npm run tauri build
```
