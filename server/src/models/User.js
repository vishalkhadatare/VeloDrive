import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 32,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
      index: true,
    },
    phone: { type: String, trim: true, default: "", maxlength: 30 },
    accountRole: {
      type: String,
      enum: ["Personal", "Developer", "Administrator", "Power User"],
      default: "Personal",
    },
    location: { type: String, trim: true, default: "", maxlength: 100 },
    bio: { type: String, trim: true, default: "", maxlength: 300 },
    passwordHash: { type: String, required: true, select: false },
    lastLoginAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

/**
 * Converts a User document into a safe public profile object without sensitive hashes.
 */
export function toPublicUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    fullName: doc.fullName,
    username: doc.username,
    email: doc.email,
    phone: doc.phone || "",
    accountRole: doc.accountRole || "Personal",
    location: doc.location || "",
    bio: doc.bio || "",
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    lastLoginAt: doc.lastLoginAt
      ? new Date(doc.lastLoginAt).toISOString()
      : new Date().toISOString(),
  };
}

export const User = mongoose.models.User || mongoose.model("User", userSchema);
