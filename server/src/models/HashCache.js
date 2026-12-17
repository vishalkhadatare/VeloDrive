import mongoose from "mongoose";

const HashCacheSchema = new mongoose.Schema(
  {
    path: { type: String, required: true, unique: true },
    sizeBytes: { type: Number, required: true },
    modifiedAt: { type: Number, required: true },
    fullHash: { type: String, required: true },
    updatedAt: { type: Number, required: true },
  },
  { timestamps: false }
);

export const HashCache = mongoose.model("HashCache", HashCacheSchema);
