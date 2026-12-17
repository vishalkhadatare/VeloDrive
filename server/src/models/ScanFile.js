import mongoose from "mongoose";

const ScanFileSchema = new mongoose.Schema(
  {
    scanId: { type: String, required: true, index: true },
    kind: { type: String, enum: ["large", "old", "temp"], required: true },
    path: { type: String, required: true },
    name: { type: String, required: true },
    parentDir: { type: String, required: true },
    extension: { type: String, default: "" },
    category: { type: String, default: "other" },
    sizeBytes: { type: Number, required: true },
    modifiedAt: { type: Number, required: true },
    accessedAt: { type: Number, default: null },
    accessReliable: { type: Boolean, default: false },
    isProtected: { type: Boolean, default: false },
    sourceLabel: { type: String, default: "Temporary File" },
  },
  { timestamps: false }
);

ScanFileSchema.index({ scanId: 1, kind: 1, sizeBytes: -1 });
ScanFileSchema.index({ path: 1 });

export const ScanFile = mongoose.model("ScanFile", ScanFileSchema);
