import mongoose from "mongoose";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";

export function safeInternalActionUrl(url) {
  if (typeof url !== "string" || !url.startsWith("/dashboard/")) return null;
  if (url.includes("://") || url.includes("\\") || url.includes("..")) return null;
  return url;
}

export async function createNotification({ senderId, recipientId, type, title, message, relatedEntityType, relatedEntityId, actionUrl, dedupeKey }) {
  const safeUrl = safeInternalActionUrl(actionUrl);
  if (!safeUrl) throw new Error("Invalid internal notification action URL");
  if (!mongoose.isValidObjectId(senderId) || !mongoose.isValidObjectId(recipientId) || !mongoose.isValidObjectId(relatedEntityId)) {
    throw new Error("Invalid notification entity");
  }
  try {
    const result = await Notification.updateOne(
      { recipient: recipientId, dedupeKey },
      { $setOnInsert: { sender: senderId, recipient: recipientId, type, title, message, relatedEntityType, relatedEntityId, actionUrl: safeUrl, isRead: false, readAt: null, dedupeKey } },
      { upsert: true }
    );
    return Boolean(result.upsertedCount);
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}

export async function generateAnnouncementNotifications(announcement, senderId, type = "ANNOUNCEMENT_PUBLISHED") {
  const recipients = await User.find({ accountStatus: "ACTIVE" }).select("_id");

  let created = 0;
  for (const recipient of recipients) {
    const inserted = await createNotification({
      senderId,
      recipientId: recipient._id,
      type,
      title: type === "ANNOUNCEMENT_CREATED" ? "Announcement created" : announcement.title,
      message: announcement.summary || announcement.title,
      relatedEntityType: "Announcement",
      relatedEntityId: announcement._id,
      actionUrl: `/dashboard/announcements/${announcement._id}`,
      dedupeKey: `announcement:${type}:${announcement._id.toString()}:${recipient._id.toString()}`
    });
    if (inserted) created += 1;
  }
  return { eligibleRecipients: recipients.length, notificationsCreated: created };
}

export async function generateEventNotifications(event, senderId, type = "EVENT_CREATED") {
  const recipients = await User.find({ accountStatus: "ACTIVE" }).select("_id");
  let created = 0;
  for (const recipient of recipients) {
    const inserted = await createNotification({
      senderId,
      recipientId: recipient._id,
      type,
      title: type === "EVENT_PUBLISHED" ? "Event published" : "Event created",
      message: event.title,
      relatedEntityType: "Event",
      relatedEntityId: event._id,
      actionUrl: `/dashboard/events/${event._id}`,
      dedupeKey: `event:${type}:${event._id.toString()}:${recipient._id.toString()}`
    });
    if (inserted) created += 1;
  }
  return { eligibleRecipients: recipients.length, notificationsCreated: created };
}
