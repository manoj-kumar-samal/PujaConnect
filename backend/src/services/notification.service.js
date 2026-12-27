import mongoose from "mongoose";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { enqueueSmsForNotification } from "./sms.service.js";

export function safeInternalActionUrl(url) {
  if (typeof url !== "string" || !url.startsWith("/dashboard/")) return null;
  if (url.includes("://") || url.includes("\\") || url.includes("..")) return null;
  return url;
}

export async function createNotification({ senderId, recipientId, type, title, message, relatedEntityType, relatedEntityId, actionUrl, dedupeKey }) {
  const safeUrl = safeInternalActionUrl(actionUrl);
  if (!safeUrl) throw new Error("Invalid internal notification action URL");
  if ((senderId && !mongoose.isValidObjectId(senderId)) || !mongoose.isValidObjectId(recipientId) || !mongoose.isValidObjectId(relatedEntityId)) {
    throw new Error("Invalid notification entity");
  }
  if (typeof dedupeKey !== "string" || !dedupeKey.trim()) throw new Error("Notification dedupe key is required");
  try {
    const result = await Notification.updateOne(
      { recipient: recipientId, dedupeKey },
      { $setOnInsert: { sender: senderId || null, recipient: recipientId, type, title, message, relatedEntityType, relatedEntityId, actionUrl: safeUrl, isRead: false, readAt: null, dedupeKey } },
      { upsert: true }
    );
    if (!result.upsertedCount) return false;
    try {
      await enqueueSmsForNotification({
        _id: result.upsertedId,
        recipientId,
        type,
        title,
        message,
        actionUrl: safeUrl
      });
    } catch (error) {
      console.error("Could not queue notification SMS:", {
        notificationId: result.upsertedId?.toString(),
        type,
        error: error.message
      });
    }
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}

export async function createNotificationSafely(notification) {
  try {
    return await createNotification(notification);
  } catch (error) {
    console.error("Could not create in-app notification:", {
      type: notification.type,
      relatedEntityId: notification.relatedEntityId?.toString?.(),
      error: error.message
    });
    return false;
  }
}

export async function generateAnnouncementNotifications(announcement, senderId, type = "ANNOUNCEMENT_PUBLISHED") {
  try {
    const filter = { accountStatus: "ACTIVE" };
    if (announcement.audienceType === "ROLES") filter.role = { $in: announcement.audienceRoles || [] };
    if (announcement.audienceType === "INDIVIDUALS") filter._id = { $in: announcement.audienceUsers || [] };
    const recipients = await User.find(filter).select("_id");
    let created = 0;
    for (const recipient of recipients) {
      const inserted = await createNotificationSafely({
        senderId,
        recipientId: recipient._id,
        type,
        title: announcement.title,
        message: announcement.summary || announcement.title,
        relatedEntityType: "Announcement",
        relatedEntityId: announcement._id,
        actionUrl: `/dashboard/announcements/visible/${announcement._id}`,
        dedupeKey: `announcement:${type}:${announcement._id.toString()}:${recipient._id.toString()}`
      });
      if (inserted) created += 1;
    }
    return { eligibleRecipients: recipients.length, notificationsCreated: created };
  } catch (error) {
    console.error("Could not generate announcement notifications:", error.message);
    return { eligibleRecipients: 0, notificationsCreated: 0 };
  }
}

export async function generateEventNotifications(event, senderId, type = "EVENT_CREATED") {
  try {
    const recipients = await User.find({ accountStatus: "ACTIVE" }).select("_id");
    let created = 0;
    for (const recipient of recipients) {
      const inserted = await createNotificationSafely({
        senderId,
        recipientId: recipient._id,
        type,
        title: type === "EVENT_CANCELLED" ? "Event cancelled" : "Event published",
        message: event.title,
        relatedEntityType: "Event",
        relatedEntityId: event._id,
        actionUrl: type === "EVENT_CANCELLED" ? "/dashboard/notifications" : `/dashboard/events/${event._id}`,
        dedupeKey: `event:${type}:${event._id.toString()}:${recipient._id.toString()}`
      });
      if (inserted) created += 1;
    }
    return { eligibleRecipients: recipients.length, notificationsCreated: created };
  } catch (error) {
    console.error("Could not generate event notifications:", error.message);
    return { eligibleRecipients: 0, notificationsCreated: 0 };
  }
}

export async function notifyFinancialUsers({ senderId = null, type, title, message, relatedEntityId, actionUrl, dedupeKey }) {
  try {
    const filter = { accountStatus: "ACTIVE", role: { $in: ["ADMIN", "TREASURER"] } };
    if (senderId) filter._id = { $ne: senderId };
    const recipients = await User.find(filter).select("_id");
    let notificationsCreated = 0;
    for (const recipient of recipients) {
      const created = await createNotificationSafely({
        senderId,
        recipientId: recipient._id,
        type,
        title,
        message,
        relatedEntityType: type.startsWith("DONATION_") ? "Donation" : "Expense",
        relatedEntityId,
        actionUrl,
        dedupeKey: `${dedupeKey}:${recipient._id.toString()}`
      });
      if (created) notificationsCreated += 1;
    }
    return { eligibleRecipients: recipients.length, notificationsCreated };
  } catch (error) {
    console.error("Could not generate financial notifications:", { type, error: error.message });
    return { eligibleRecipients: 0, notificationsCreated: 0 };
  }
}
