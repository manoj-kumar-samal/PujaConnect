import { z } from "zod";
import mongoose from "mongoose";
import { Event, EVENT_TYPES, EVENT_STATUSES } from "../models/Event.js";
import { Task } from "../models/Task.js";
import { generateEventNumber, recordEventTaskAudit } from "../services/eventTask.service.js";
import { generateEventNotifications } from "../services/notification.service.js";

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
function serialize(event) {
  const obj = event.toObject ? event.toObject() : { ...event };
  obj.id = obj._id;
  delete obj._id;
  delete obj.__v;
  delete obj.createdBy;
  delete obj.updatedBy;
  return obj;
}
const baseSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(3000).optional().or(z.literal("")).transform((v) => v || null),
  eventType: z.enum(EVENT_TYPES),
  startDateTime: z.coerce.date(),
  endDateTime: z.coerce.date(),
  venue: z.string().trim().max(200).optional().or(z.literal("")).transform((v) => v || null),
  address: z.string().trim().max(500).optional().or(z.literal("")).transform((v) => v || null),
  isPublic: z.boolean().optional(),
  coverImageUrl: z.union([z.string().url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  }, "Cover image URL must use HTTPS"), z.literal("")]).optional().transform((v) => v || null)
}).strict();

export async function publicEvents(req, res, next) {
  try {
    const parsed = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20)
    }).safeParse(req.query);
    if (!parsed.success) throw Object.assign(new Error("Invalid query parameters"), { statusCode: 400 });
    const filter = { status: "PUBLISHED", isPublic: true };
    const [events, total] = await Promise.all([
      Event.find(filter).sort({ startDateTime: 1 }).skip((parsed.data.page - 1) * parsed.data.limit).limit(parsed.data.limit),
      Event.countDocuments(filter)
    ]);
    res.json({ success: true, data: { events: events.map((event) => ({
      id: event._id,
      title: event.title,
      eventType: event.eventType,
      startDateTime: event.startDateTime,
      endDateTime: event.endDateTime,
      venue: event.venue,
      description: event.description,
      coverImageUrl: event.coverImageUrl
    })), pagination: { page: parsed.data.page, limit: parsed.data.limit, total, totalPages: Math.ceil(total / parsed.data.limit) } } });
  } catch (error) { next(error); }
}

export async function publicEvent(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Event not found" });
    const event = await Event.findOne({ _id: req.params.id, status: "PUBLISHED", isPublic: true });
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    res.json({ success: true, data: { event: { id: event._id, title: event.title, eventType: event.eventType, startDateTime: event.startDateTime, endDateTime: event.endDateTime, venue: event.venue, description: event.description, coverImageUrl: event.coverImageUrl } } });
  } catch (error) { next(error); }
}

export async function listEvents(req, res, next) {
  try {
    const parsed = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      eventType: z.enum(EVENT_TYPES).optional(),
      status: z.enum(EVENT_STATUSES).optional(),
      dateFrom: z.coerce.date().optional(),
      dateTo: z.coerce.date().optional(),
      sort: z.enum(["startDateTime", "-startDateTime", "title", "-title", "createdAt", "-createdAt"]).default("-startDateTime")
    }).safeParse(req.query);
    if (!parsed.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; error.details = parsed.error.flatten(); throw error; }
    const q = parsed.data;
    const filter = {};
    if (q.eventType) filter.eventType = q.eventType;
    if (q.status) filter.status = q.status;
    if (q.dateFrom || q.dateTo) {
      filter.startDateTime = {};
      if (q.dateFrom) filter.startDateTime.$gte = q.dateFrom;
      if (q.dateTo) { const end = new Date(q.dateTo); end.setHours(23, 59, 59, 999); filter.startDateTime.$lte = end; }
    }
    if (q.search) {
      const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ title: { $regex: escaped, $options: "i" } }, { eventNumber: { $regex: escaped, $options: "i" } }, { venue: { $regex: escaped, $options: "i" } }];
    }
    if (req.user.role === "MEMBER") {
      filter.status = "PUBLISHED";
    }
    if (req.user.role === "TREASURER") filter.status = "PUBLISHED";
    const [events, total] = await Promise.all([Event.find(filter).sort(q.sort).skip((q.page - 1) * q.limit).limit(q.limit), Event.countDocuments(filter)]);
    res.json({ success: true, data: { events: events.map(serialize), pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } } });
  } catch (error) { next(error); }
}

export async function getEvent(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Event not found" });
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if ((req.user.role === "MEMBER" || req.user.role === "TREASURER") && event.status !== "PUBLISHED") {
      return res.status(403).json({ success: false, message: "This event is not published" });
    }
    res.json({ success: true, data: { event: serialize(event) } });
  } catch (error) { next(error); }
}

export async function createEvent(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can manage events" });
    const input = validate(baseSchema.extend({ status: z.enum(["DRAFT", "PUBLISHED"]).optional() }), req.body);
    if (input.endDateTime <= input.startDateTime) return res.status(400).json({ success: false, message: "End date and time must be later than start date and time" });
    let event;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        event = await Event.create({ ...input, status: input.status || "DRAFT", eventNumber: await generateEventNumber(input.startDateTime), createdBy: req.user._id, updatedBy: req.user._id });
        break;
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    if (!event) throw new Error("Unable to create event after identifier conflicts");
    await recordEventTaskAudit(req.user, "EVENT_CREATED", "Event", event);
    if (event.status === "PUBLISHED") await generateEventNotifications(event, req.user._id, "EVENT_PUBLISHED");
    res.status(201).json({ success: true, data: { event: serialize(event) } });
  } catch (error) { next(error); }
}

export async function updateEvent(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can manage events" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Event not found" });
    const input = validate(baseSchema.partial(), req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    const start = input.startDateTime || event.startDateTime;
    const end = input.endDateTime || event.endDateTime;
    if (end <= start) return res.status(400).json({ success: false, message: "End date and time must be later than start date and time" });
    const before = event.toObject();
    Object.assign(event, input, { updatedBy: req.user._id });
    await event.save();
    await recordEventTaskAudit(req.user, "EVENT_UPDATED", "Event", event, { before: { title: before.title, status: before.status }, after: { title: event.title, status: event.status } });
    res.json({ success: true, data: { event: serialize(event) } });
  } catch (error) { next(error); }
}

export async function changeEventStatus(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can manage events" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Event not found" });
    const input = validate(z.object({ status: z.enum(EVENT_STATUSES) }).strict(), req.body);
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if (event.status === "CANCELLED" && input.status === "CANCELLED") return res.status(409).json({ success: false, message: "Event is already cancelled" });
    const before = event.status;
    event.status = input.status;
    event.updatedBy = req.user._id;
    await event.save();
    const action = input.status === "PUBLISHED" ? "EVENT_PUBLISHED" : input.status === "CANCELLED" ? "EVENT_CANCELLED" : "EVENT_UPDATED";
    await recordEventTaskAudit(req.user, action, "Event", event, { beforeStatus: before, afterStatus: event.status });
    if (input.status === "PUBLISHED" || (input.status === "CANCELLED" && before === "PUBLISHED")) {
      await generateEventNotifications(event, req.user._id, input.status === "PUBLISHED" ? "EVENT_PUBLISHED" : "EVENT_CANCELLED");
    }
    res.json({ success: true, data: { event: serialize(event) } });
  } catch (error) { next(error); }
}

export async function deleteEvent(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can delete events" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Event not found" });
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if (event.status === "CANCELLED") return res.status(409).json({ success: false, message: "Event is already cancelled" });
    const beforeStatus = event.status;
    event.status = "CANCELLED";
    event.updatedBy = req.user._id;
    await event.save();
    await recordEventTaskAudit(req.user, "EVENT_CANCELLED", "Event", event, { beforeStatus, afterStatus: "CANCELLED" });
    if (beforeStatus === "PUBLISHED") await generateEventNotifications(event, req.user._id, "EVENT_CANCELLED");
    res.json({ success: true, data: { event: serialize(event) } });
  } catch (error) { next(error); }
}

export async function getEventTasks(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Event not found" });
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ success: false, message: "Event not found" });
    if ((req.user.role === "MEMBER" || req.user.role === "TREASURER") && event.status !== "PUBLISHED") return res.status(403).json({ success: false, message: "This event is not published" });
    const tasks = await Task.find({ eventId: event._id }).populate("assignedTo", "fullName role accountStatus").sort({ dueDate: 1, createdAt: -1 });
    res.json({ success: true, data: { tasks } });
  } catch (error) { next(error); }
}
