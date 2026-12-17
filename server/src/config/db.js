import mongoose from "mongoose";

/**
 * Establishes a MongoDB connection using Mongoose and configures clean error listeners.
 */
export async function connectDB(uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/velodrive") {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
  });
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
