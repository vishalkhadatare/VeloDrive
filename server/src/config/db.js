import mongoose from "mongoose";

let connectedUri = null;

/**
 * Establishes a MongoDB connection using Mongoose and records the exact URI
 * (supporting mongodb+srv:// Atlas clusters cleanly for worker threads).
 */
export async function connectDB(uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/velodrive") {
  if (mongoose.connection.readyState === 1 && connectedUri) {
    return mongoose.connection;
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
  });
  connectedUri = uri;
  return mongoose.connection;
}

export function getConnectedUri() {
  return connectedUri;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connectedUri = null;
}
