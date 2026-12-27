import { z } from "zod";
import mongoose from "mongoose";
import { Task, TASK_PRIORITIES, TASK_STATUSES } from "../models/Task.js";
import { Event } from "../models/Event.js";
import { User } from "../models/User.js";
import { Member } from "../models/Member.js";
import { AuditLog } from "../models/AuditLog.js";
import { generateTaskNumber, recordEventTaskAudit } from "../services/eventTask.service.js";
import { createNotificationSafely } from "../services/notification.service.js";

function validate(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const error = new Error("Invalid request");
    error.statusCode = 400;
    error.details = result.error.flatten();
    throw error;
  }
  return result.data;
}
function managementRole(role) { return role === "ADMIN" || role === "SECRETARY"; }
function statusRole(role) { return role === "ADMIN" || role === "TREASURER" || role === "SECRETARY"; }
function serialize(task) {
  const obj = task.toObject ? task.toObject() : { ...task };
  obj.id = obj._id;
  delete obj._id;
  delete obj.__v;
  delete obj.createdBy;
  delete obj.updatedBy;
  return obj;
}

async function notifyTaskRecipients(task, actorId, type) {
  const recipientIds = new Set([
    ...(task.assignedTo || []).map((id) => id._id ? id._id.toString() : id.toString()),
    task.createdBy ? (task.createdBy._id ? task.createdBy._id.toString() : task.createdBy.toString()) : null
  ].filter(Boolean));
  recipientIds.delete(actorId.toString());
  const recipients = await User.find({ _id: { $in: [...recipientIds] }, accountStatus: "ACTIVE" }).select("_id");
  for (const recipient of recipients) {
    await createNotificationSafely({
      senderId: actorId,
      recipientId: recipient._id,
      type,
      title: type === "TASK_COMPLETED" ? "Task completed" : type === "TASK_STATUS_CHANGED" ? "Task status updated" : "Task updated",
      message: task.title,
      relatedEntityType: "Task",
      relatedEntityId: task._id,
      actionUrl: `/dashboard/tasks/${task._id}`,
      dedupeKey: `task:${type}:${task._id.toString()}:${recipient._id.toString()}:${task.updatedAt?.toISOString?.() || Date.now()}`
    });
  }
}

async function validateAssignments(ids) {
  const unique = [...new Set(ids)];
  const members = await Member.find({ linkedUserId: { $in: unique.map((id) => new mongoose.Types.ObjectId(id)) }, status: "ACTIVE" }).select("linkedUserId");
  const memberIds = new Set(members.map((member) => member.linkedUserId.toString()));
  const users = await User.find({ _id: { $in: unique }, accountStatus: "ACTIVE", role: "MEMBER" }).select("_id role");
  const validIds = new Set(users.map((user) => user._id.toString()).filter((id) => memberIds.has(id)));
  const invalid = unique.filter((id) => !validIds.has(id));
  if (invalid.length) {
    const error = new Error("Assigned users must be active members with active linked login accounts");
    error.statusCode = 400;
    error.details = { invalidAssignedUserIds: invalid };
    throw error;
  }
  return unique;
}

const createSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(3000).optional().or(z.literal("")).transform((v) => v || null),
  eventId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal("")]).optional(),
  assignedTo: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).optional().default([]),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  startDate: z.coerce.date().optional(),
  dueDate: z.coerce.date().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED"]).optional()
}).strict();

export async function listTasks(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER", "SECRETARY", "MEMBER"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Task records are restricted" });
    }
    const parsed = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      eventId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      assignedTo: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
      status: z.enum(TASK_STATUSES).optional(),
      priority: z.enum(TASK_PRIORITIES).optional(),
      dueFrom: z.coerce.date().optional(),
      dueTo: z.coerce.date().optional(),
      sort: z.enum(["dueDate", "-dueDate", "priority", "-priority", "createdAt", "-createdAt", "title", "-title"]).default("-createdAt")
    }).safeParse(req.query);
    if (!parsed.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; error.details = parsed.error.flatten(); throw error; }
    const q = parsed.data;
    const filter = {};
    if (q.eventId) filter.eventId = q.eventId;
    if (q.assignedTo) filter.assignedTo = q.assignedTo;
    if (q.status) filter.status = q.status;
    if (q.priority) filter.priority = q.priority;
    if (q.dueFrom || q.dueTo) {
      filter.dueDate = {};
      if (q.dueFrom) filter.dueDate.$gte = q.dueFrom;
      if (q.dueTo) { const end = new Date(q.dueTo); end.setHours(23, 59, 59, 999); filter.dueDate.$lte = end; }
    }
    if (q.search) {
      const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ title: { $regex: escaped, $options: "i" } }, { taskNumber: { $regex: escaped, $options: "i" } }];
    }
    if (req.user.role === "MEMBER") filter.assignedTo = req.user._id;
    const [tasks, total] = await Promise.all([
      Task.find(filter).populate("assignedTo", "fullName role accountStatus").populate("eventId", "title eventNumber").sort(q.sort).skip((q.page - 1) * q.limit).limit(q.limit),
      Task.countDocuments(filter)
    ]);
    res.json({ success: true, data: { tasks: tasks.map(serialize), pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } } });
  } catch (error) { next(error); }
}

export async function getTask(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Task not found" });
    const task = await Task.findById(req.params.id).populate("assignedTo", "fullName role accountStatus").populate("eventId", "title eventNumber");
    if (!task) return res.status(404).json({ success: false, message: "Task not found" });
    if (!managementRole(req.user.role) && req.user.role !== "TREASURER" && !task.assignedTo.some((user) => user._id.equals(req.user._id))) {
      return res.status(403).json({ success: false, message: "You can only access tasks assigned to you" });
    }
    res.json({ success: true, data: { task: serialize(task) } });
  } catch (error) { next(error); }
}

export async function createTask(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can create tasks" });
    const input = validate(createSchema, req.body);
    if (input.startDate && input.dueDate && input.dueDate < input.startDate) return res.status(400).json({ success: false, message: "Due date cannot be before start date" });
    if (input.eventId) {
      const event = await Event.findById(input.eventId);
      if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    }
    const assignedTo = await validateAssignments(input.assignedTo);
    let task;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        task = await Task.create({ ...input, eventId: input.eventId || null, assignedTo, status: input.status || "TODO", taskNumber: await generateTaskNumber(input.startDate || new Date()), createdBy: req.user._id, updatedBy: req.user._id });
        break;
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    if (!task) throw new Error("Unable to create task after identifier conflicts");
    await recordEventTaskAudit(req.user, "TASK_CREATED", "Task", task, { assignedTo });
    if (assignedTo.length) {
      await recordEventTaskAudit(req.user, "TASK_ASSIGNED", "Task", task, { assignedTo });
      for (const recipientId of assignedTo) {
        await createNotificationSafely({
          senderId: req.user._id,
          recipientId,
          type: "TASK_ASSIGNED",
          title: "New task assigned",
          message: task.title,
          relatedEntityType: "Task",
          relatedEntityId: task._id,
          actionUrl: `/dashboard/tasks/${task._id}`,
          dedupeKey: `task-assigned:${task._id.toString()}:${recipientId}`
        });
      }
    }
    res.status(201).json({ success: true, data: { task: serialize(task) } });
  } catch (error) { next(error); }
}

export async function updateTask(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can update task details" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Task not found" });
    const input = validate(z.object({
      title: z.string().trim().min(2).max(150).optional(),
      description: z.union([z.string().trim().max(3000), z.literal("")]).optional().transform((v) => v || null),
      eventId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal("")]).optional(),
      priority: z.enum(TASK_PRIORITIES).optional(),
      startDate: z.union([z.coerce.date(), z.literal("")]).optional(),
      dueDate: z.union([z.coerce.date(), z.literal("")]).optional()
    }).strict(), req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ success: false, message: "Task not found" });
    const start = input.startDate === "" ? null : input.startDate || task.startDate;
    const due = input.dueDate === "" ? null : input.dueDate || task.dueDate;
    if (start && due && due < start) return res.status(400).json({ success: false, message: "Due date cannot be before start date" });
    const before = task.toObject();
    for (const [key, value] of Object.entries(input)) task[key] = key === "eventId" ? value || null : value;
    task.updatedBy = req.user._id;
    await task.save();
    await recordEventTaskAudit(req.user, "TASK_UPDATED", "Task", task, { before: { title: before.title, priority: before.priority }, after: { title: task.title, priority: task.priority } });
    await notifyTaskRecipients(task, req.user._id, "TASK_UPDATED");
    res.json({ success: true, data: { task: serialize(task) } });
  } catch (error) { next(error); }
}

const allowedTransitions = {
  TODO: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["BLOCKED", "COMPLETED", "TODO", "CANCELLED"],
  BLOCKED: ["IN_PROGRESS", "COMPLETED", "TODO", "CANCELLED"],
  COMPLETED: ["IN_PROGRESS", "TODO"],
  CANCELLED: []
};

export async function changeTaskStatus(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Task not found" });
    const input = validate(z.object({ status: z.enum(TASK_STATUSES), completionNotes: z.string().trim().max(3000).optional().or(z.literal("")).transform((v) => v || null) }).strict(), req.body);
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ success: false, message: "Task not found" });
    if (!statusRole(req.user.role) && !task.assignedTo.some((id) => id.equals(req.user._id))) {
      return res.status(403).json({ success: false, message: "You can only update tasks assigned to you" });
    }
    if (!managementRole(req.user.role) && input.status === "CANCELLED") return res.status(403).json({ success: false, message: "Assignees cannot cancel tasks" });
    if (!allowedTransitions[task.status].includes(input.status)) return res.status(409).json({ success: false, message: `Invalid status transition from ${task.status} to ${input.status}` });
    const before = task.status;
    task.status = input.status;
    task.completionNotes = input.completionNotes !== undefined ? input.completionNotes : task.completionNotes;
    task.completedAt = input.status === "COMPLETED" ? new Date() : null;
    task.updatedBy = req.user._id;
    await task.save();
    const action = before === "COMPLETED" && input.status !== "COMPLETED" ? "TASK_REOPENED" : input.status === "COMPLETED" ? "TASK_COMPLETED" : input.status === "CANCELLED" ? "TASK_CANCELLED" : "TASK_STATUS_CHANGED";
    await recordEventTaskAudit(req.user, action, "Task", task, { beforeStatus: before, afterStatus: task.status, completionNotes: task.completionNotes });
    await notifyTaskRecipients(task, req.user._id, action === "TASK_COMPLETED" ? "TASK_COMPLETED" : "TASK_STATUS_CHANGED");
    res.json({ success: true, data: { task: serialize(task) } });
  } catch (error) { next(error); }
}

export async function assignTask(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can assign tasks" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Task not found" });
    const input = validate(z.object({ assignedTo: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)) }).strict(), req.body);
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ success: false, message: "Task not found" });
    const before = task.assignedTo.map((id) => id.toString());
    const assignedTo = await validateAssignments(input.assignedTo);
    task.assignedTo = assignedTo;
    task.updatedBy = req.user._id;
    await task.save();
    const action = before.length ? "TASK_REASSIGNED" : "TASK_ASSIGNED";
    await recordEventTaskAudit(req.user, action, "Task", task, { before: before, after: assignedTo });
    for (const recipientId of assignedTo) {
      if (!before.includes(recipientId)) {
        await createNotificationSafely({
          senderId: req.user._id,
          recipientId,
          type: "TASK_REASSIGNED",
          title: before.length ? "Task reassigned to you" : "New task assigned",
          message: task.title,
          relatedEntityType: "Task",
          relatedEntityId: task._id,
          actionUrl: `/dashboard/tasks/${task._id}`,
          dedupeKey: `task-reassigned:${task._id.toString()}:${recipientId}:${task.updatedAt.toISOString()}`
        });
      }
    }
    res.json({ success: true, data: { task: serialize(task) } });
  } catch (error) { next(error); }
}

export async function myTasks(req, res, next) {
  try {
    if (req.user.role !== "MEMBER") return res.status(403).json({ success: false, message: "My tasks are available to members" });
    const tasks = await Task.find({ assignedTo: req.user._id }).populate("eventId", "title eventNumber").sort({ dueDate: 1, createdAt: -1 });
    res.json({ success: true, data: { tasks: tasks.map((task) => ({ ...serialize(task), overdue: Boolean(task.dueDate && task.dueDate < new Date() && !["COMPLETED", "CANCELLED"].includes(task.status)) })) } });
  } catch (error) { next(error); }
}

export async function getTaskHistory(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Task not found" });
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ success: false, message: "Task not found" });
    if (!managementRole(req.user.role) && !task.assignedTo.some((id) => id.equals(req.user._id))) return res.status(403).json({ success: false, message: "Task history is restricted" });
    const history = await AuditLog.find({ "details.entityType": "Task", "details.entityId": task._id.toString() }).sort({ createdAt: -1 }).limit(200).populate("actorId", "fullName role");
    res.json({ success: true, data: { history } });
  } catch (error) { next(error); }
}

export async function getTaskStats(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === "MEMBER") filter.assignedTo = req.user._id;
    else if (!["ADMIN", "SECRETARY"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Task reports are restricted" });
    const tasks = await Task.find(filter).select("status dueDate");
    const now = new Date();
    const stats = {
      activeTasks: tasks.filter((task) => !["COMPLETED", "CANCELLED"].includes(task.status)).length,
      pendingTasks: tasks.filter((task) => task.status === "TODO").length,
      inProgressTasks: tasks.filter((task) => task.status === "IN_PROGRESS").length,
      completedTasks: tasks.filter((task) => task.status === "COMPLETED").length,
      overdueTasks: tasks.filter((task) => task.dueDate && task.dueDate < now && !["COMPLETED", "CANCELLED"].includes(task.status)).length
    };
    const recentTasks = await Task.find(filter).populate("assignedTo", "fullName role").sort({ createdAt: -1 }).limit(10);
    res.json({ success: true, data: { ...stats, recentTaskAssignments: recentTasks.map(serialize) } });
  } catch (error) { next(error); }
}
