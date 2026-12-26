import { Router } from "express";
import multer from "multer";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import {
  uploadGalleryFile,
  listGallery,
  publicGallery,
  moderateGalleryUpload,
  deleteGalleryUpload
} from "../controllers/gallery.controller.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm"];
    callback(allowed.includes(file.mimetype) ? null : new Error("Unsupported gallery file type"), allowed.includes(file.mimetype));
  }
});

function uploadMiddleware(req, res, next) {
  upload.single("file")(req, res, (error) => {
    if (!error) return next();
    error.statusCode = 400;
    next(error);
  });
}

export const galleryRouter = Router();

galleryRouter.get("/public", publicGallery);
galleryRouter.use(authenticate);
galleryRouter.get("/", authorizePermissions("gallery.view"), listGallery);
galleryRouter.post("/", authorizePermissions("gallery.upload"), uploadMiddleware, uploadGalleryFile);
galleryRouter.patch("/:id/status", authorizePermissions("gallery.moderate"), moderateGalleryUpload);
galleryRouter.delete("/:id", authorizePermissions("gallery.view"), deleteGalleryUpload);
