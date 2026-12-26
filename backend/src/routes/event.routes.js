import { Router } from "express";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import { listEvents, getEvent, createEvent, updateEvent, changeEventStatus, deleteEvent, getEventTasks, publicEvents, publicEvent } from "../controllers/event.controller.js";

export const eventRouter = Router();

eventRouter.get("/public", publicEvents);
eventRouter.get("/public/:id", publicEvent);
eventRouter.use(authenticate);
eventRouter.get("/", listEvents);
eventRouter.post("/", authorizePermissions("events.manage"), createEvent);
eventRouter.get("/:id", getEvent);
eventRouter.patch("/:id", authorizePermissions("events.manage"), updateEvent);
eventRouter.patch("/:id/status", authorizePermissions("events.manage"), changeEventStatus);
eventRouter.delete("/:id", authorizePermissions("events.manage"), deleteEvent);
eventRouter.get("/:id/tasks", getEventTasks);
