export type NavPage =
  | "dashboard"
  | "quick-scan"
  | "deep-scan"
  | "duplicates"
  | "large-files"
  | "old-files"
  | "storage-analyzer"
  | "cleanup-center"
  | "scan-history"
  | "snapshot"
  | "settings"
  | "profile";

export type AccountRole = "Personal" | "Developer" | "Administrator" | "Power User";

export interface UserProfile {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  accountRole: AccountRole;
  location: string;
  bio: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface SignUpPayload {
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  accountRole?: AccountRole;
  location?: string;
  bio?: string;
  password: string;
}

export interface SignInPayload {
  identifier: string;
  password: string;
}

export interface UpdateProfilePayload {
  fullName?: string;
  phone?: string;
  accountRole?: AccountRole;
  location?: string;
  bio?: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export type ThemeMode = "dark" | "light" | "system";

export type FileCategory =
  | "images"
  | "videos"
  | "documents"
  | "audio"
  | "applications"
  | "archives"
  | "temporary"
  | "other";

export type ScanMode = "quick" | "deep" | "custom";

export interface DriveInfo {
  name: string;
  mountPoint: string;
  fileSystem: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
  isRemovable: boolean;
  isReadOnly: boolean;
  accessible: boolean;
  accessError?: string | null;
}

export interface FileEntry {
  id?: number;
  path: string;
  name: string;
  parentDir: string;
  extension: string;
  category: FileCategory;
  sizeBytes: number;
  modifiedAt: number;
  accessedAt: number | null;
  accessReliable: boolean;
  isProtected: boolean;
  hash?: string | null;
}

export interface FolderStat {
  path: string;
  name: string;
  sizeBytes: number;
  fileCount: number;
  folderCount: number;
}

export interface CategoryStat {
  category: FileCategory;
  label: string;
  sizeBytes: number;
  fileCount: number;
}

export interface DuplicateFileItem {
  path: string;
  name: string;
  parentDir: string;
  sizeBytes: number;
  category: FileCategory;
  modifiedAt: number;
  isProtected: boolean;
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  copyCount: number;
  recoverableBytes: number;
  category: FileCategory;
  files: DuplicateFileItem[];
}

export interface ScanErrorItem {
  path: string;
  reason: string;
  isPermissionError: boolean;
}

export interface ScanProgressEvent {
  scanId: string;
  status: "running" | "paused" | "completed" | "cancelled" | "failed";
  phase: string;
  progressPercent: number;
  filesScanned: number;
  foldersScanned: number;
  bytesAnalyzed: number;
  currentFolder: string;
  currentFile: string;
  speedFilesPerSec: number;
  etaSeconds: number | null;
  permissionErrors: number;
  skippedFiles: number;
}

export interface TempCandidate {
  path: string;
  name: string;
  parentDir: string;
  sizeBytes: number;
  modifiedAt: number;
  sourceLabel: string;
}

export interface ScanSummary {
  scanId: string;
  mode: ScanMode;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  targets: string[];
  filesScanned: number;
  foldersScanned: number;
  totalBytesAnalyzed: number;
  duplicateGroupsCount: number;
  duplicateFilesCount: number;
  duplicateRecoverableBytes: number;
  largeFilesCount: number;
  oldFilesCount: number;
  tempFilesCount: number;
  tempBytes: number;
  potentiallyRecoverableBytes: number;
  permissionErrorsCount: number;
  skippedFilesCount: number;
  status: string;
}

export interface DriveScanStat {
  drive: string;
  filesScanned: number;
  foldersScanned: number;
  bytesAnalyzed: number;
  largeFilesCount: number;
  duplicateFilesCount: number;
}

export interface ScanResultPayload {
  summary: ScanSummary;
  categories: CategoryStat[];
  largestFolders: FolderStat[];
  duplicateGroups: DuplicateGroup[];
  largeFiles: FileEntry[];
  oldFiles: FileEntry[];
  tempCandidates: TempCandidate[];
  errors: ScanErrorItem[];
  driveStats?: DriveScanStat[];
}

export interface FolderTreeNode {
  path: string;
  name: string;
  sizeBytes: number;
  fileCount: number;
  hasChildren: boolean;
}

export interface FolderContents {
  currentPath: string;
  parentPath: string | null;
  folders: FolderTreeNode[];
  files: FileEntry[];
}

export interface DeletionRequest {
  paths: string[];
  permanent: boolean;
  source: string;
}

export interface DeletionItemResult {
  path: string;
  sizeBytes: number;
  success: boolean;
  error?: string | null;
}

export interface DeletionResult {
  totalRequested: number;
  succeededCount: number;
  failedCount: number;
  reclaimedBytes: number;
  permanent: boolean;
  results: DeletionItemResult[];
}

export interface CleanupHistoryRecord {
  id: number;
  executedAt: number;
  source: string;
  permanent: boolean;
  filesDeleted: number;
  filesFailed: number;
  reclaimedBytes: number;
}

export interface AppSettings {
  theme: ThemeMode;
  defaultScanLocations: string[];
  excludedFolders: string[];
  maxConcurrency: number;
  minDuplicateSizeBytes: number;
  hashPartialThresholdBytes: number;
  largeFileThresholdBytes: number;
  oldFileDaysThreshold: number;
  confirmBeforeRecycle: boolean;
  doubleConfirmPermanent: boolean;
  onboardingCompleted: boolean;
}

export interface PermissionCheckResult {
  path: string;
  readable: boolean;
  writable: boolean;
  error?: string | null;
  isElevated: boolean;
}

export interface QuickScanConfig {
  targets: string[];
  exclusions: string[];
  maxConcurrency: number;
  largeFileThresholdBytes: number;
  minDuplicateSizeBytes: number;
}

export interface CustomScanConfig {
  targets: string[];
  categories: FileCategory[];
  minFileSizeBytes: number;
  largeFileThresholdBytes: number;
  oldFileDaysThreshold: number;
  minDuplicateSizeBytes: number;
  exclusions: string[];
  maxConcurrency: number;
  computeDuplicates: boolean;
}
