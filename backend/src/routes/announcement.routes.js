import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import { rateLimitKeyGenerator } from "../middleware/rateLimitKeyGenerator.js";
import {
  listAnnouncements,
  getAnnouncement,
  createAnnouncement,
  updateAnnouncement,
  publishAnnouncement,
  archiveAnnouncement,
  visibleAnnouncements,
  visibleAnnouncement,
  publicAnnouncements,
  publicAnnouncement,
  announcementStatistics,
  announcementHistory,
  audienceUsers
} from "../controllers/announcement.controller.js";

export const announcementRouter = Router();

announcementRouter.get("/public", publicAnnouncements);
announcementRouter.get("/public/:id", publicAnnouncement);
announcementRouter.use(authenticate);

const managementLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many announcement requests. Try again later." }
});

announcementRouter.get("/visible", visibleAnnouncements);
announcementRouter.get("/audience-users", managementLimiter, authorizePermissions("announcements.manage"), audienceUsers);
announcementRouter.get("/visible/:id", visibleAnnouncement);
announcementRouter.get("/", managementLimiter, authorizePermissions("announcements.manage"), listAnnouncements);
announcementRouter.post("/", managementLimiter, authorizePermissions("announcements.manage"), createAnnouncement);
announcementRouter.get("/:id/statistics", managementLimiter, announcementStatistics);
announcementRouter.get("/:id/history", managementLimiter, announcementHistory);
announcementRouter.get("/:id", getAnnouncement);
announcementRouter.patch("/:id", managementLimiter, authorizePermissions("announcements.manage"), updateAnnouncement);
announcementRouter.patch("/:id/publish", managementLimiter, authorizePermissions("announcements.manage"), publishAnnouncement);
announcementRouter.patch("/:id/archive", managementLimiter, authorizePermissions("announcements.manage"), archiveAnnouncement);
announcementRouter.delete("/:id", managementLimiter, authorizePermissions("announcements.manage"), archiveAnnouncement);
