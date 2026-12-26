import { Router } from "express";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import { listTasks, getTask, createTask, updateTask, changeTaskStatus, assignTask, myTasks, getTaskHistory, getTaskStats } from "../controllers/task.controller.js";

export const taskRouter = Router();
taskRouter.use(authenticate);
taskRouter.get("/my-tasks", myTasks);
taskRouter.get("/stats", authorizePermissions("tasks.view"), getTaskStats);
taskRouter.get("/", authorizePermissions("tasks.view"), listTasks);
taskRouter.post("/", authorizePermissions("tasks.manage"), createTask);
taskRouter.get("/:id/history", authorizePermissions("tasks.view"), getTaskHistory);
taskRouter.patch("/:id/status", authorizePermissions("tasks.view"), changeTaskStatus);
taskRouter.patch("/:id/assign", authorizePermissions("tasks.manage"), assignTask);
taskRouter.get("/:id", authorizePermissions("tasks.view"), getTask);
taskRouter.patch("/:id", authorizePermissions("tasks.manage"), updateTask);
