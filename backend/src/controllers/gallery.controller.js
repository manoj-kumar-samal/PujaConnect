import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";

const UPLOAD_DIRECTORY = path.join(process.cwd(), "uploads");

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
    rejectionReason: item.rejectionReason || null
  };
}

function canManageAll(req) {
  return req.user.role === "ADMIN" || req.user.role === "SECRETARY";
}

export async function uploadGalleryFile(req, res, next) {
  try {
    if (!req.file) {
      const error = new Error("A photo or video file is required");
      error.statusCode = 400;
      throw error;
    }
    const extension = path.extname(req.file.originalname).toLowerCase() || ".bin";
    const storedName = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}${extension}`;
    const storedPath = path.join(UPLOAD_DIRECTORY, storedName);
    await fs.mkdir(UPLOAD_DIRECTORY, { recursive: true });
    await fs.writeFile(storedPath, req.file.buffer);

    const item = {
      fileName: req.file.originalname,
      storedName,
      fileUrl: `/uploads/${storedName}`,
      mimeType: req.file.mimetype,
      mediaType: req.file.mimetype.startsWith("video/") ? "VIDEO" : "PHOTO",
      size: req.file.size,
      status: "PENDING",
      uploaderId: req.user._id,
      uploaderName: req.user.fullName,
      createdAt: new Date(),
      approvedAt: null,
      rejectedAt: null,
      rejectionReason: null
    };
    try {
      const result = await collection().insertOne(item);
      res.status(201).json({ success: true, data: { upload: serialize({ ...item, _id: result.insertedId }) } });
    } catch (error) {
      await fs.unlink(storedPath).catch(() => {});
      throw error;
    }
  } catch (error) { next(error); }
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
    const filter = query.data.status ? { status: query.data.status } : {};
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
    const items = await collection().find({ status: "APPROVED" }).sort({ approvedAt: -1, createdAt: -1 }).limit(100).toArray();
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
      ? { status: "APPROVED", approvedAt: now, approvedBy: req.user._id, rejectedAt: null, rejectionReason: null }
      : { status: "REJECTED", rejectedAt: now, rejectedBy: req.user._id, approvedAt: null, rejectionReason: input.data.rejectionReason || null };
    await collection().updateOne({ _id: item._id }, { $set: update });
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
    await fs.unlink(path.join(UPLOAD_DIRECTORY, item.storedName)).catch(() => {});
    res.json({ success: true, message: "Upload deleted" });
  } catch (error) { next(error); }
}
