import mongoose from "mongoose";

const CleanupHistorySchema = new mongoose.Schema(
  {
    userId: { type: String, default: null, index: true },
    executedAt: { type: Number, required: true, index: true },
    source: { type: String, required: true },
    permanent: { type: Boolean, required: true },
    filesDeleted: { type: Number, required: true },
    filesFailed: { type: Number, required: true },
    reclaimedBytes: { type: Number, required: true },
  },
  { timestamps: false }
);

export const CleanupHistory = mongoose.model("CleanupHistory", CleanupHistorySchema);
