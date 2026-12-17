import mongoose from "mongoose";

const DuplicateFileItemSchema = new mongoose.Schema(
  {
    path: { type: String, required: true },
    name: { type: String, required: true },
    parentDir: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    category: { type: String, required: true },
    modifiedAt: { type: Number, required: true },
    isProtected: { type: Boolean, default: false },
  },
  { _id: false }
);

const DuplicateGroupSchema = new mongoose.Schema(
  {
    scanId: { type: String, required: true, index: true },
    hash: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    copyCount: { type: Number, required: true },
    recoverableBytes: { type: Number, required: true, index: true },
    category: { type: String, required: true },
    files: [DuplicateFileItemSchema],
  },
  { timestamps: false }
);

DuplicateGroupSchema.index({ scanId: 1, recoverableBytes: -1 });
DuplicateGroupSchema.index({ "files.path": 1 });

export const DuplicateGroup = mongoose.model("DuplicateGroup", DuplicateGroupSchema);
