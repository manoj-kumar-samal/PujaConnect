import { Router } from "express";
import { authenticateUser, authorizeRoles } from "../middleware/auth.middleware.js";
import {
  summaryController,
  financialOverviewController,
  monthlyStatisticsController,
  recentTransactionsController,
  upcomingEventsController,
  recentAnnouncementsController,
  myTasksController
} from "../controllers/dashboard.controller.js";

export const dashboardRouter = Router();

dashboardRouter.use(authenticateUser);

dashboardRouter.get("/summary", authorizeRoles("ADMIN", "TREASURER", "SECRETARY", "MEMBER", "VOLUNTEER"), summaryController);
dashboardRouter.get("/financial-overview", authorizeRoles("ADMIN", "TREASURER"), financialOverviewController);
dashboardRouter.get("/monthly-statistics", authorizeRoles("ADMIN", "TREASURER"), monthlyStatisticsController);
dashboardRouter.get("/recent-transactions", authorizeRoles("ADMIN", "TREASURER"), recentTransactionsController);
dashboardRouter.get("/upcoming-events", authorizeRoles("ADMIN", "TREASURER", "SECRETARY", "MEMBER", "VOLUNTEER"), upcomingEventsController);
dashboardRouter.get("/recent-announcements", authorizeRoles("ADMIN", "TREASURER", "SECRETARY", "MEMBER", "VOLUNTEER"), recentAnnouncementsController);
dashboardRouter.get("/my-tasks", authorizeRoles("ADMIN", "SECRETARY", "MEMBER", "VOLUNTEER"), myTasksController);
