import { z } from "zod";
import mongoose from "mongoose";
import { Announcement, ANNOUNCEMENT_PRIORITIES, ANNOUNCEMENT_STATUSES, ANNOUNCEMENT_AUDIENCES, USER_ROLES_FOR_AUDIENCE } from "../models/Announcement.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { AuditLog } from "../models/AuditLog.js";
import { generateAnnouncementNotifications } from "../services/notification.service.js";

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
function makeSlug(title) {
  return title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 170);
}
async function audit(actor, action, announcement, details = {}) {
  await AuditLog.create({
    action,
    actorId: actor._id,
    targetId: null,
    details: { entityType: "Announcement", announcementId: announcement._id.toString(), slug: announcement.slug, ...details },
    ipAddress: null
  });
}
function serialize(a) {
  const obj = a.toObject ? a.toObject() : { ...a };
  obj.id = obj._id;
  delete obj._id;
  delete obj.__v;
  delete obj.createdBy;
  delete obj.updatedBy;
  return obj;
}

function serializePublic(a) {
  const obj = serialize(a);
  delete obj.audienceType;
  delete obj.audienceRoles;
  delete obj.audienceUsers;
  return obj;
}
async function validateAudience(input) {
  if (input.audienceType === "ROLES" && (!input.audienceRoles || input.audienceRoles.length === 0)) {
    const error = new Error("At least one audience role is required"); error.statusCode = 400; throw error;
  }
  if (input.audienceType === "INDIVIDUALS") {
    if (!input.audienceUsers || input.audienceUsers.length === 0) {
      const error = new Error("At least one audience user is required"); error.statusCode = 400; throw error;
    }
    const unique = [...new Set(input.audienceUsers)];
    const users = await User.find({ _id: { $in: unique }, accountStatus: "ACTIVE" }).select("_id");
    if (users.length !== unique.length) {
      const error = new Error("Audience users must be valid active users"); error.statusCode = 400; throw error;
    }
  }
  if (input.audienceType === "ALL") {
    input.audienceRoles = [];
    input.audienceUsers = [];
  }
  if (input.audienceType === "ROLES") input.audienceUsers = [];
  if (input.audienceType === "INDIVIDUALS") input.audienceRoles = [];
  return input;
}
const baseSchema = z.object({
  title: z.string().trim().min(2).max(160),
  titleOr: z.union([z.string().trim().min(1).max(160), z.literal("")]).optional().transform((v) => v || null),
  summaryOr: z.union([z.string().trim().max(500), z.literal("")]).optional().transform((v) => v || null),
  contentOr: z.union([z.string().trim().min(1).max(10000), z.literal("")]).optional().transform((v) => v || null),
  summary: z.string().trim().max(500).optional().or(z.literal("")).transform((v) => v || null),
  content: z.string().trim().min(1).max(10000),
  category: z.string().trim().min(2).max(100),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).default("NORMAL"),
  audienceType: z.enum(ANNOUNCEMENT_AUDIENCES),
  audienceRoles: z.array(z.enum(USER_ROLES_FOR_AUDIENCE)).optional().default([]),
  audienceUsers: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).optional().default([]),
  expiresAt: z.union([z.coerce.date(), z.literal("")]).optional().transform((v) => v || null)
}).strict();

export async function listAnnouncements(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Announcement management is restricted" });
    const q = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      status: z.enum(ANNOUNCEMENT_STATUSES).optional(),
      category: z.string().trim().max(100).optional(),
      priority: z.enum(ANNOUNCEMENT_PRIORITIES).optional()
    }).safeParse(req.query);
    if (!q.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; error.details = q.error.flatten(); throw error; }
    const filter = {};
    if (q.data.status) filter.status = q.data.status;
    if (q.data.category) filter.category = q.data.category;
    if (q.data.priority) filter.priority = q.data.priority;
    if (q.data.search) {
      const escaped = q.data.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ title: { $regex: escaped, $options: "i" } }, { summary: { $regex: escaped, $options: "i" } }, { content: { $regex: escaped, $options: "i" } }];
    }
    const [announcements, total] = await Promise.all([
      Announcement.find(filter).sort({ publishedAt: -1, createdAt: -1 }).skip((q.data.page - 1) * q.data.limit).limit(q.data.limit),
      Announcement.countDocuments(filter)
    ]);
    res.json({ success: true, data: { announcements: announcements.map(serialize), pagination: { page: q.data.page, limit: q.data.limit, total, totalPages: Math.ceil(total / q.data.limit) } } });
  } catch (error) { next(error); }
}

export async function getAnnouncement(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Announcement management is restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    res.json({ success: true, data: { announcement: serialize(announcement) } });
  } catch (error) { next(error); }
}

export async function createAnnouncement(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can manage announcements" });
    const input = await validateAudience(validate(baseSchema, req.body));
    let slug = makeSlug(input.title);
    if (!slug) { const error = new Error("Invalid announcement title"); error.statusCode = 400; throw error; }
    for (let index = 0; ; index += 1) {
      const candidate = index ? `${slug}-${index + 1}` : slug;
      if (!(await Announcement.exists({ slug: candidate }))) { slug = candidate; break; }
    }
    const announcement = await Announcement.create({ ...input, slug, status: "DRAFT", createdBy: req.user._id, updatedBy: req.user._id });
    await audit(req.user, "ANNOUNCEMENT_CREATED", announcement);
    await generateAnnouncementNotifications(announcement, req.user._id, "ANNOUNCEMENT_CREATED");
    res.status(201).json({ success: true, data: { announcement: serialize(announcement) } });
  } catch (error) { next(error); }
}

export async function updateAnnouncement(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can manage announcements" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const input = validate(baseSchema.partial(), req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    if (announcement.status === "ARCHIVED") return res.status(409).json({ success: false, message: "Archived announcements cannot be edited" });
    const merged = {
      title: input.title ?? announcement.title,
      titleOr: input.titleOr !== undefined ? input.titleOr : announcement.titleOr,
      summaryOr: input.summaryOr !== undefined ? input.summaryOr : announcement.summaryOr,
      contentOr: input.contentOr !== undefined ? input.contentOr : announcement.contentOr,
      summary: input.summary ?? announcement.summary,
      content: input.content ?? announcement.content,
      category: input.category ?? announcement.category,
      priority: input.priority ?? announcement.priority,
      audienceType: input.audienceType ?? announcement.audienceType,
      audienceRoles: input.audienceRoles ?? announcement.audienceRoles,
      audienceUsers: input.audienceUsers ?? announcement.audienceUsers,
      expiresAt: input.expiresAt !== undefined ? input.expiresAt : announcement.expiresAt
    };
    await validateAudience(merged);
    const before = announcement.toObject();
    Object.assign(announcement, merged, { updatedBy: req.user._id });
    await announcement.save();
    await audit(req.user, "ANNOUNCEMENT_UPDATED", announcement, { beforeStatus: before.status, afterStatus: announcement.status });
    res.json({ success: true, data: { announcement: serialize(announcement) } });
  } catch (error) { next(error); }
}

export async function publishAnnouncement(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can publish announcements" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    let announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    if (announcement.status === "PUBLISHED") {
      const result = await generateAnnouncementNotifications(announcement, req.user._id);
      return res.json({ success: true, data: { announcement: serialize(announcement), notifications: result, duplicatePublishPrevented: true } });
    }
    if (announcement.status === "ARCHIVED") return res.status(409).json({ success: false, message: "Archived announcements cannot be published" });
    await validateAudience(announcement.toObject());
    const claimed = await Announcement.findOneAndUpdate(
      { _id: announcement._id, status: "DRAFT" },
      { $set: { status: "PUBLISHED", publishedAt: new Date(), updatedBy: req.user._id } },
      { returnDocument: "after" }
    );
    if (!claimed) {
      const retried = await Announcement.findById(announcement._id);
      if (!retried || retried.status !== "PUBLISHED") return res.status(409).json({ success: false, message: "Announcement cannot be published concurrently" });
      const result = await generateAnnouncementNotifications(retried, req.user._id);
      return res.json({ success: true, data: { announcement: serialize(retried), notifications: result, duplicatePublishPrevented: true } });
    }
    const eligible = await generateAnnouncementNotifications(claimed, req.user._id);
    announcement = claimed;
    await audit(req.user, "ANNOUNCEMENT_PUBLISHED", announcement, { eligibleRecipients: eligible.eligibleRecipients, notificationsCreated: eligible.notificationsCreated });
    await audit(req.user, "ANNOUNCEMENT_NOTIFICATION_GENERATED", announcement, eligible);
    res.json({ success: true, data: { announcement: serialize(announcement), notifications: eligible } });
  } catch (error) { next(error); }
}

export async function archiveAnnouncement(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and secretaries can archive announcements" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    if (announcement.status === "ARCHIVED") return res.status(409).json({ success: false, message: "Announcement is already archived" });
    announcement.status = "ARCHIVED";
    announcement.archivedAt = new Date();
    announcement.updatedBy = req.user._id;
    await announcement.save();
    await audit(req.user, "ANNOUNCEMENT_ARCHIVED", announcement);
    res.json({ success: true, data: { announcement: serialize(announcement) } });
  } catch (error) { next(error); }
}

export async function audienceUsers(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Audience user lookup is restricted" });
    const users = await User.find({ accountStatus: "ACTIVE" })
      .select("fullName role accountStatus")
      .sort({ fullName: 1 })
      .limit(500);
    res.json({
      success: true,
      data: { users: users.map((user) => ({ id: user._id, fullName: user.fullName, role: user.role, accountStatus: user.accountStatus })) }
    });
  } catch (error) { next(error); }
}

export async function visibleAnnouncements(req, res, next) {
  try {
    const q = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), search: z.string().trim().max(100).optional() }).safeParse(req.query);
    if (!q.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; throw error; }
    const now = new Date();
    const filter = {
      status: "PUBLISHED",
      $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }, {
        $or: [
          { audienceType: "ALL" },
          { audienceType: "ROLES", audienceRoles: req.user.role },
          { audienceType: "INDIVIDUALS", audienceUsers: req.user._id }
        ]
      }]
    };
    if (q.data.search) {
      const escaped = q.data.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$and.push({ $or: [{ title: { $regex: escaped, $options: "i" } }, { summary: { $regex: escaped, $options: "i" } }, { content: { $regex: escaped, $options: "i" } }] });
    }

    const [announcements, total] = await Promise.all([
      Announcement.find(filter).sort({ publishedAt: -1, createdAt: -1 }).skip((q.data.page - 1) * q.data.limit).limit(q.data.limit),
      Announcement.countDocuments(filter)
    ]);
    res.json({ success: true, data: { announcements: announcements.map(serialize), pagination: { page: q.data.page, limit: q.data.limit, total, totalPages: Math.ceil(total / q.data.limit) } } });
  } catch (error) { next(error); }
}

export async function publicAnnouncements(req, res, next) {
  try {
    const q = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional()
    }).safeParse(req.query);
    if (!q.success) {
      const error = new Error("Invalid query parameters");
      error.statusCode = 400;
      throw error;
    }
    const now = new Date();
    const filter = {
      status: "PUBLISHED",
      audienceType: "ALL",
      publishedAt: { $lte: now },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }]
    };
    if (q.data.search) {
      const escaped = q.data.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$and = [{ $or: [
        { title: { $regex: escaped, $options: "i" } },
        { summary: { $regex: escaped, $options: "i" } },
        { content: { $regex: escaped, $options: "i" } }
      ] }];
    }
    const [announcements, total] = await Promise.all([
      Announcement.find(filter).sort({ publishedAt: -1, createdAt: -1 }).skip((q.data.page - 1) * q.data.limit).limit(q.data.limit),
      Announcement.countDocuments(filter)
    ]);
    res.json({
      success: true,
      data: {
        announcements: announcements.map(serializePublic),
        pagination: { page: q.data.page, limit: q.data.limit, total, totalPages: Math.ceil(total / q.data.limit) }
      }
    });
  } catch (error) { next(error); }
}

export async function publicAnnouncement(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const now = new Date();
    const announcement = await Announcement.findOne({
      _id: req.params.id,
      status: "PUBLISHED",
      audienceType: "ALL",
      publishedAt: { $lte: now },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }]
    });
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    res.json({ success: true, data: { announcement: serializePublic(announcement) } });
  } catch (error) { next(error); }
}

export async function visibleAnnouncement(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const now = new Date();
    const announcement = await Announcement.findOne({
      _id: req.params.id,
      status: "PUBLISHED",
      $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }, {
        $or: [
          { audienceType: "ALL" },
          { audienceType: "ROLES", audienceRoles: req.user.role },
          { audienceType: "INDIVIDUALS", audienceUsers: req.user._id }
        ]
      }]
    });
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    res.json({ success: true, data: { announcement: serialize(announcement) } });
  } catch (error) { next(error); }
}

export async function announcementStatistics(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Announcement statistics are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    const notifications = await Notification.find({ relatedEntityType: "Announcement", relatedEntityId: announcement._id }).select("isRead recipient");
    res.json({ success: true, data: {
      announcementId: announcement._id,
      eligibleRecipients: notifications.length,
      notificationsCreated: notifications.length,
      readCount: notifications.filter((item) => item.isRead).length,
      unreadCount: notifications.filter((item) => !item.isRead).length
    } });
  } catch (error) { next(error); }
}

export async function announcementHistory(req, res, next) {
  try {
    if (!managementRole(req.user.role)) return res.status(403).json({ success: false, message: "Announcement history is restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Announcement not found" });
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).json({ success: false, message: "Announcement not found" });
    const history = await AuditLog.find({ "details.entityType": "Announcement", "details.announcementId": announcement._id.toString() }).sort({ createdAt: -1 }).limit(200).populate("actorId", "fullName role");
    res.json({ success: true, data: { history } });
  } catch (error) { next(error); }
}
