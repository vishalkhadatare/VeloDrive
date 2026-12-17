import mongoose from "mongoose";

const DEFAULT_EXCLUDED = process.platform === "win32"
  ? [
      "C:\\Windows",
      "C:\\Program Files",
      "C:\\Program Files (x86)",
      "C:\\ProgramData\\Microsoft",
      "C:\\$Recycle.Bin",
      "C:\\System Volume Information",
      "D:\\$Recycle.Bin",
      "D:\\System Volume Information",
    ]
  : ["/proc", "/sys", "/dev", "/System", "/Library"];

const SettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    theme: { type: String, enum: ["dark", "light", "system"], default: "dark" },
    defaultScanLocations: { type: [String], default: [] },
    excludedFolders: { type: [String], default: DEFAULT_EXCLUDED },
    maxConcurrency: { type: Number, default: 8, min: 1, max: 16 },
    minDuplicateSizeBytes: { type: Number, default: 16384 },
    hashPartialThresholdBytes: { type: Number, default: 16384 },
    largeFileThresholdBytes: { type: Number, default: 100 * 1024 * 1024 },
    oldFileDaysThreshold: { type: Number, default: 90 },
    confirmBeforeRecycle: { type: Boolean, default: true },
    doubleConfirmPermanent: { type: Boolean, default: true },
    onboardingCompleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

SettingSchema.statics.getOrCreateDefaults = async function getOrCreateDefaults() {
  let doc = await this.findOne({ key: "default" }).lean();
  if (!doc) {
    doc = (await this.create({ key: "default" })).toObject();
  }
  return {
    theme: doc.theme,
    defaultScanLocations: doc.defaultScanLocations,
    excludedFolders: doc.excludedFolders,
    maxConcurrency: doc.maxConcurrency,
    minDuplicateSizeBytes: doc.minDuplicateSizeBytes,
    hashPartialThresholdBytes: doc.hashPartialThresholdBytes,
    largeFileThresholdBytes: doc.largeFileThresholdBytes,
    oldFileDaysThreshold: doc.oldFileDaysThreshold,
    confirmBeforeRecycle: doc.confirmBeforeRecycle,
    doubleConfirmPermanent: doc.doubleConfirmPermanent,
    onboardingCompleted: doc.onboardingCompleted,
  };
};

export const Setting = mongoose.model("Setting", SettingSchema);
