import { Router } from "express";
import { getDatabaseStatus } from "../config/database.js";

export const healthRouter = Router();

healthRouter.get("/", (req, res) => {
  const databaseStatus = getDatabaseStatus();
  res.status(databaseStatus === "connected" ? 200 : 503).json({
    success: databaseStatus === "connected",
    message: "PujaConnect API",
    data: {
      status: databaseStatus === "connected" ? "healthy" : "degraded",
      database: databaseStatus,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    }
  });
});
