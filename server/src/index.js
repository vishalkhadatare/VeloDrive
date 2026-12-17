process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || "16";
import "dotenv/config";
import { createApp } from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";

const PORT = Number(process.env.PORT) || 5000;

async function bootstrap() {
  try {
    await connectDB();
    console.log("[VeloDrive] Connected to MongoDB");
    const app = createApp();
    const server = app.listen(PORT, "127.0.0.1", () => {
      console.log(`[VeloDrive] Express API listening on http://127.0.0.1:${PORT}`);
    });

    const shutdown = async () => {
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (err) {
    console.error("[VeloDrive] Failed to start server:", err.message);
    process.exit(1);
  }
}

bootstrap();
