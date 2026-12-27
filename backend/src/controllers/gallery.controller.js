import crypto from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { User } from "../models/User.js";
import { createNotification } from "../services/notification.service.js";
import { inspectGalleryFile } from "../utils/galleryUpload.js";
import { uploadMediaToStorage, deleteMediaFromStorage } from "../services/media.service.js";
import { AuditLog } from "../models/AuditLog.js";

function collection() {
  return mongoose.connection.db.collection("gallery_uploads");
}

function serialize(item) {
  return {
    id: item._id.toString(),
    fileName: item.fileName,
    fileUrl: item.fileUrl,
    mimeType: item.mimeType,
    mediaType: item.mediaType,
    size: item.size,
    status: item.status,
    uploaderId: item.uploaderId.toString(),
    uploaderName: item.uploaderName,
    createdAt: item.createdAt,
    approvedAt: item.approvedAt || null,
    rejectedAt: item.rejectedAt || null,
    rejectionReason: item.rejectionReason || null,
    reviewedById: (item.approvedBy || item.rejectedBy)?.toString() || null,
    reviewedAt: item.approvedAt || item.rejectedAt || null,
    batchId: item.batchId || null
  };
}

function canManageAll(req) {
  return req.user.role === "ADMIN" || req.user.role === "SECRETARY";
}

export async function uploadGalleryFile(req, res, next) {
  try {
    const files = [...(req.files?.file || []), ...(req.files?.files || [])];
    if (!files.length) {
      const error = new Error("A photo or video file is required");
      error.statusCode = 400;
      throw error;
    }
    const parsedBatchId = z.string().uuid().optional().safeParse(req.body?.batchId);
    if (!parsedBatchId.success) {
      const error = new Error("Invalid upload batch identifier");
      error.statusCode = 400;
      throw error;
    }
    const batchId = parsedBatchId.data || crypto.randomUUID();
    const previousBatch = await collection().findOne({ batchId, uploaderId: req.user._id });
    if (previousBatch) return res.status(409).json({ success: false, message: "This gallery batch was already submitted" });
    const results = [];
    const savedUploads = [];

    for (const [index, file] of files.entries()) {
      const inspected = inspectGalleryFile(file);
      if (inspected.error) {
        results.push({ index, fileName: file.originalname, success: false, message: inspected.error });
        continue;
      }

      try {
        const stored = await uploadMediaToStorage({
          buffer: file.buffer,
          fileName: inspected.fileName,
          mimeType: inspected.mimeType,
          folder: "gallery"
        });
        const item = {
          fileName: inspected.fileName,
          storedName: stored.providerPublicId,
          fileUrl: stored.url,
          provider: stored.provider,
          providerPublicId: stored.providerPublicId,
          mimeType: inspected.mimeType,
          mediaType: inspected.mimeType.startsWith("video/") ? "VIDEO" : "PHOTO",
          size: file.size,
          status: "PENDING",
          uploaderId: req.user._id,
          uploaderName: req.user.fullName,
          batchId,
          createdAt: new Date(),
          approvedAt: null,
          rejectedAt: null,
          rejectionReason: null
        };
        const inserted = await collection().insertOne(item);
        const upload = serialize({ ...item, _id: inserted.insertedId });
        savedUploads.push({ ...item, _id: inserted.insertedId });
        results.push({ index, fileName: item.fileName, success: true, upload });
      } catch (error) {
        console.error("Failed to save a gallery upload:", error);
        results.push({ index, fileName: inspected.fileName, success: false, message: "This file could not be saved" });
      }
    }

    if (savedUploads.length) {
      await notifyGalleryReviewers(savedUploads, req.user._id, batchId);
    }

    const statusCode = savedUploads.length ? 201 : 400;
    res.status(statusCode).json({
      success: savedUploads.length > 0,
      data: {
        batchId,
        uploads: savedUploads.map(serialize),
        results,
        ...(savedUploads.length === 1 ? { upload: serialize(savedUploads[0]) } : {})
      }
    });
  } catch (error) { next(error); }
}

async function notifyGalleryReviewers(uploads, senderId, batchId) {
  try {
    const reviewers = await User.find({
      role: { $in: ["ADMIN", "SECRETARY"] },
      accountStatus: "ACTIVE"
    }).select("_id");
    const firstUpload = uploads[0];

    await Promise.all(reviewers.map(async (reviewer) => {
      try {
        await createNotification({
          senderId,
          recipientId: reviewer._id,
          type: "GALLERY_UPLOAD_SUBMITTED",
          title: "Gallery uploads awaiting review",
          message: `${uploads.length} new gallery ${uploads.length === 1 ? "file is" : "files are"} awaiting approval.`,
          relatedEntityType: "GalleryUpload",
          relatedEntityId: firstUpload._id,
          actionUrl: "/dashboard/gallery?status=PENDING",
          dedupeKey: `gallery-upload:${senderId.toString()}:${batchId}:${reviewer._id.toString()}`
        });
      } catch (error) {
        console.error("Failed to create a gallery reviewer notification:", error);
      }
    }));
  } catch (error) {
    console.error("Failed to load gallery reviewers for notification:", error);
  }
}

export async function listGallery(req, res, next) {
  try {
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional()
    }).safeParse(req.query);
    if (!query.success) {
      const error = new Error("Invalid query parameters");
      error.statusCode = 400;
      throw error;
    }
    let filter;
    if (canManageAll(req)) {
      filter = query.data.status ? { status: query.data.status } : {};
    } else if (query.data.status && query.data.status !== "APPROVED") {
      filter = { status: query.data.status, uploaderId: req.user._id };
    } else if (query.data.status === "APPROVED") {
      filter = { status: "APPROVED" };
    } else {
      filter = { $or: [{ status: "APPROVED" }, { uploaderId: req.user._id }] };
    }
    const [items, total] = await Promise.all([
      collection().find(filter).sort({ createdAt: -1 }).skip((query.data.page - 1) * query.data.limit).limit(query.data.limit).toArray(),
      collection().countDocuments(filter)
    ]);
    res.json({
      success: true,
      data: {
        uploads: items.map(serialize),
        pagination: { page: query.data.page, limit: query.data.limit, total, totalPages: Math.ceil(total / query.data.limit) }
      }
    });
  } catch (error) { next(error); }
}

export async function publicGallery(req, res, next) {
  try {
    const items = await collection().find({ status: "APPROVED" }).sort({ approvedAt: -1, createdAt: -1 }).toArray();
    res.json({ success: true, data: { uploads: items.map(serialize) } });
  } catch (error) { next(error); }
}

export async function moderateGalleryUpload(req, res, next) {
  try {
    const input = z.object({
      status: z.enum(["APPROVED", "REJECTED"]),
      rejectionReason: z.string().trim().max(500).optional()
    }).safeParse(req.body);
    if (!input.success) {
      const error = new Error("Invalid moderation status");
      error.statusCode = 400;
      throw error;
    }
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Upload not found" });
    const item = await collection().findOne({ _id: new mongoose.Types.ObjectId(req.params.id), status: "PENDING" });
    if (!item) return res.status(404).json({ success: false, message: "Pending upload not found" });
    const now = new Date();
    const update = input.data.status === "APPROVED"
      ? { status: "APPROVED", approvedAt: now, approvedBy: req.user._id, rejectedAt: null, rejectedBy: null, rejectionReason: null }
      : { status: "REJECTED", rejectedAt: now, rejectedBy: req.user._id, approvedAt: null, approvedBy: null, rejectionReason: input.data.rejectionReason || null };
    const updated = await collection().updateOne({ _id: item._id, status: "PENDING" }, { $set: update });
    if (updated.matchedCount !== 1) return res.status(409).json({ success: false, message: "This upload has already been reviewed" });
    await AuditLog.create({
      action: input.data.status === "APPROVED" ? "GALLERY_UPLOAD_APPROVED" : "GALLERY_UPLOAD_REJECTED",
      actorId: req.user._id,
      targetId: item.uploaderId,
      details: {
        galleryUploadId: item._id.toString(),
        fileName: item.fileName,
        status: input.data.status,
        rejectionReason: input.data.rejectionReason || null
      },
      ipAddress: req.ip
    });
    try {
      await createNotification({
        senderId: req.user._id,
        recipientId: item.uploaderId,
        type: input.data.status === "APPROVED" ? "GALLERY_UPLOAD_APPROVED" : "GALLERY_UPLOAD_REJECTED",
        title: input.data.status === "APPROVED" ? "Gallery upload approved" : "Gallery upload rejected",
        message: input.data.status === "APPROVED"
          ? `${item.fileName} was approved for the public gallery.`
          : `${item.fileName} was rejected${input.data.rejectionReason ? `: ${input.data.rejectionReason}` : "."}`,
        relatedEntityType: "GalleryUpload",
        relatedEntityId: item._id,
        actionUrl: "/dashboard/gallery",
        dedupeKey: `gallery-decision:${item._id.toString()}:${input.data.status}`
      });
    } catch (error) {
      console.error("Failed to create a gallery uploader notification:", error);
    }
    res.json({ success: true, data: { upload: serialize({ ...item, ...update }) } });
  } catch (error) { next(error); }
}

export async function deleteGalleryUpload(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Upload not found" });
    const item = await collection().findOne({ _id: new mongoose.Types.ObjectId(req.params.id) });
    if (!item) return res.status(404).json({ success: false, message: "Upload not found" });
    if (!canManageAll(req) && item.uploaderId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "You can only delete your own uploads" });
    }
    await collection().deleteOne({ _id: item._id });
    await deleteMediaFromStorage(item).catch((error) => console.error("Failed to delete gallery media:", error.message));
    res.json({ success: true, message: "Upload deleted" });
  } catch (error) { next(error); }
}
