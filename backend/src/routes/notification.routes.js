import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { listNotifications, unreadNotificationCount, markNotificationRead, markAllNotificationsRead } from "../controllers/notification.controller.js";

export const notificationRouter = Router();
notificationRouter.use(authenticate);
notificationRouter.get("/unread-count", unreadNotificationCount);
notificationRouter.patch("/read-all", markAllNotificationsRead);
notificationRouter.patch("/:id/read", markNotificationRead);
notificationRouter.get("/", listNotifications);
