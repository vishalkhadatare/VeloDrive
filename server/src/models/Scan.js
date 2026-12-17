import mongoose from "mongoose";

const CategoryStatSchema = new mongoose.Schema(
  {
    category: { type: String, required: true },
    label: { type: String, required: true },
    sizeBytes: { type: Number, required: true, default: 0 },
    fileCount: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const FolderStatSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    name: { type: String, required: true },
    sizeBytes: { type: Number, required: true, default: 0 },
    fileCount: { type: Number, required: true, default: 0 },
    folderCount: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const DriveScanStatSchema = new mongoose.Schema(
  {
    drive: { type: String, required: true },
    filesScanned: { type: Number, required: true, default: 0 },
    foldersScanned: { type: Number, required: true, default: 0 },
    bytesAnalyzed: { type: Number, required: true, default: 0 },
    largeFilesCount: { type: Number, required: true, default: 0 },
    duplicateFilesCount: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const ScanErrorSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    reason: { type: String, required: true },
    isPermissionError: { type: Boolean, default: false },
  },
  { _id: false }
);

const ScanSchema = new mongoose.Schema(
  {
    scanId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, default: null, index: true },
    mode: { type: String, enum: ["quick", "deep", "custom"], required: true },
    startedAt: { type: Number, required: true },
    finishedAt: { type: Number, required: true, index: true },
    durationMs: { type: Number, required: true },
    targets: [{ type: String }],
    filesScanned: { type: Number, required: true, default: 0 },
    foldersScanned: { type: Number, required: true, default: 0 },
    totalBytesAnalyzed: { type: Number, required: true, default: 0 },
    duplicateGroupsCount: { type: Number, required: true, default: 0 },
    duplicateFilesCount: { type: Number, required: true, default: 0 },
    duplicateRecoverableBytes: { type: Number, required: true, default: 0 },
    largeFilesCount: { type: Number, required: true, default: 0 },
    oldFilesCount: { type: Number, required: true, default: 0 },
    tempFilesCount: { type: Number, required: true, default: 0 },
    tempBytes: { type: Number, required: true, default: 0 },
    potentiallyRecoverableBytes: { type: Number, required: true, default: 0 },
    permissionErrorsCount: { type: Number, required: true, default: 0 },
    skippedFilesCount: { type: Number, required: true, default: 0 },
    status: { type: String, required: true },
    categories: [CategoryStatSchema],
    largestFolders: [FolderStatSchema],
    driveStats: [DriveScanStatSchema],
    errors: [ScanErrorSchema],
  },
  { timestamps: true, suppressReservedKeysWarning: true }
);

export const Scan = mongoose.model("Scan", ScanSchema);
