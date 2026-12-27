import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { ensureCsrfToken } from "./middleware/csrf.middleware.js";
import { protectGalleryMedia } from "./middleware/galleryMedia.middleware.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { memberRouter } from "./routes/member.routes.js";
import { donationRouter } from "./routes/donation.routes.js";
import { expenseRouter } from "./routes/expense.routes.js";
import { vendorRouter } from "./routes/vendor.routes.js";
import { expenseCategoryRouter } from "./routes/expenseCategory.routes.js";
import { announcementRouter } from "./routes/announcement.routes.js";
import { notificationRouter } from "./routes/notification.routes.js";
import { financialReportRouter } from "./routes/financialReport.routes.js";
import { eventRouter } from "./routes/event.routes.js";
import { taskRouter } from "./routes/task.routes.js";
import { galleryRouter } from "./routes/gallery.routes.js";

const app = express();

// Render's public load balancer is the single trusted hop.
app.set("trust proxy", env.NODE_ENV === "production" ? 1 : false);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(ensureCsrfToken);

app.use("/api/v1/health", healthRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/members", memberRouter);
app.use("/api/v1/donations", donationRouter);
app.use("/api/v1/expenses", expenseRouter);
app.use("/api/v1/vendors", vendorRouter);
app.use("/api/v1/expense-categories", expenseCategoryRouter);
app.use("/api/v1/announcements", announcementRouter);
app.use("/api/v1/notifications", notificationRouter);
app.use("/api/v1/reports/financial", financialReportRouter);
app.use("/api/v1/events", eventRouter);
app.use("/api/v1/tasks", taskRouter);
app.use("/api/v1/gallery", galleryRouter);
app.get("/uploads/:storedName", protectGalleryMedia);
app.get("/uploads/gallery/:storedName", protectGalleryMedia);
app.use("/uploads", cors({ origin: env.CORS_ORIGIN }), express.static("uploads", {
  setHeaders(res) {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  }
}));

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

export { app };

if (process.env.NODE_ENV !== "test") {
  startServer().catch((error) => {
    console.error("Failed to start PujaConnect API:", error.message);
    process.exit(1);
  });
}
