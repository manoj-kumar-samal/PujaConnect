import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { healthRouter } from "./routes/health.routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use("/api/v1/health", healthRouter);

app.use(notFoundHandler);
app.use(errorHandler);

async function startServer() {
  await connectDatabase();
  app.listen(env.PORT, () => {
    console.log(`PujaConnect API listening on http://localhost:${env.PORT}`);
  });
}

const shutdown = async (signal) => {
  console.log(`${signal} received. Closing database connection.`);
  await mongoose.disconnect();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

startServer().catch((error) => {
  console.error("Failed to start PujaConnect API:", error.message);
  process.exit(1);
});
