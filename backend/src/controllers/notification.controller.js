import { z } from "zod";
import mongoose from "mongoose";
import { Notification } from "../models/Notification.js";
import { Announcement } from "../models/Announcement.js";
import { Event } from "../models/Event.js";
import { Task } from "../models/Task.js";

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
function serialize(notification) {
  const obj = notification.toObject ? notification.toObject() : { ...notification };
  obj.id = obj._id;
  delete obj._id;
  delete obj.__v;
  delete obj.recipient;
  delete obj.dedupeKey;
  if (obj.sender) obj.senderId = obj.sender._id ? obj.sender._id.toString() : obj.sender.toString();
  return obj;
}

async function repairLegacySender(notification) {
  const senderObjectId = notification.sender?._id || notification.sender;
  if (senderObjectId && mongoose.isValidObjectId(senderObjectId)) return;
  let entity = null;
  if (notification.relatedEntityType === "Announcement") {
    entity = await Announcement.findById(notification.relatedEntityId).select("createdBy updatedBy");
  } else if (notification.relatedEntityType === "Event") {
    entity = await Event.findById(notification.relatedEntityId).select("createdBy updatedBy");
  } else if (notification.relatedEntityType === "Task") {
    entity = await Task.findById(notification.relatedEntityId).select("createdBy updatedBy");
  }
  const senderId = entity?.updatedBy || entity?.createdBy;
  if (senderId && mongoose.isValidObjectId(senderId)) {
    notification.sender = senderId;
    await Notification.updateOne(
      { _id: notification._id, recipient: notification.recipient },
      { $set: { sender: senderId } }
    );
  }
}

export async function listNotifications(req, res, next) {
  try {
    const q = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      unreadOnly: z.enum(["true", "false"]).optional(),
      language: z.enum(["en", "or"]).optional().default("en")
    }).safeParse(req.query);
    if (!q.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; throw error; }
    const filter = { recipient: req.user._id };
    if (q.data.unreadOnly === "true") filter.isRead = false;
    const [notifications, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((q.data.page - 1) * q.data.limit).limit(q.data.limit),
      Notification.countDocuments(filter)
    ]);
    const announcementIds = notifications
      .filter((item) => item.type === "ANNOUNCEMENT_PUBLISHED")
      .map((item) => item.relatedEntityId);
    const announcements = await Announcement.find({ _id: { $in: announcementIds } }).select("title titleOr");
    const announcementMap = new Map(announcements.map((item) => [item._id.toString(), item]));
    await Promise.all(notifications.map(repairLegacySender));
    const localized = notifications.map((notification) => {
      const item = serialize(notification);
      if (notification.type === "ANNOUNCEMENT_PUBLISHED") {
        const announcement = announcementMap.get(notification.relatedEntityId.toString());
        if (announcement) {
          item.localizedTitle = q.data.language === "or" ? (announcement.titleOr || announcement.title) : announcement.title;
        }
      }
      return item;
    });
    res.json({ success: true, data: { notifications: localized, pagination: { page: q.data.page, limit: q.data.limit, total, totalPages: Math.ceil(total / q.data.limit) } } });
  } catch (error) { next(error); }
}

export async function unreadNotificationCount(req, res, next) {
  try {
    const count = await Notification.countDocuments({ recipient: req.user._id, isRead: false });
    res.json({ success: true, data: { unreadCount: count } });
  } catch (error) { next(error); }
}

export async function markNotificationRead(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Notification not found" });
    const notification = await Notification.findOne({ _id: req.params.id, recipient: req.user._id });
    if (!notification) return res.status(404).json({ success: false, message: "Notification not found" });
    await repairLegacySender(notification);
    if (!notification.isRead) {
      await Notification.updateOne(
        { _id: notification._id, recipient: req.user._id },
        { $set: { isRead: true, readAt: new Date() } }
      );
      notification.isRead = true;
      notification.readAt = new Date();
    }
    const unreadCount = await Notification.countDocuments({ recipient: req.user._id, isRead: false });
    res.json({ success: true, data: { notification: serialize(notification), unreadCount } });
  } catch (error) { next(error); }
}

export async function markAllNotificationsRead(req, res, next) {
  try {
    validate(z.object({}).strict(), req.body || {});
    await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    const unreadCount = await Notification.countDocuments({ recipient: req.user._id, isRead: false });
    res.json({ success: true, data: { unreadCount } });
  } catch (error) { next(error); }
}
