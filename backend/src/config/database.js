import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDatabase() {
  mongoose.set("strictQuery", true);

  if (env.MONGODB_URI) {
    await mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DATABASE,
      serverSelectionTimeoutMS: 5000
    });
    return;
  }

  if (!env.MONGODB_PASSWORD) {
    throw new Error("MONGODB_PASSWORD is not configured");
  }

  const username = encodeURIComponent(env.MONGODB_USERNAME);
  const password = encodeURIComponent(env.MONGODB_PASSWORD);
  const database = encodeURIComponent(env.MONGODB_DATABASE);
  const mongoUri =
    `mongodb+srv://${username}:${password}@${env.MONGODB_HOST}/` +
    `${database}?retryWrites=true&w=majority`;

  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 5000
  });
}

export function getDatabaseStatus() {
  return mongoose.connection.readyState === 1 ? "connected" : "disconnected";
}

