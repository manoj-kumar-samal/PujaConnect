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
import { MAX_GALLERY_FILES, MAX_GALLERY_FILE_SIZE } from "../utils/galleryUpload.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_GALLERY_FILE_SIZE, files: MAX_GALLERY_FILES }
});

function uploadMiddleware(req, res, next) {
  upload.fields([
    { name: "file", maxCount: 1 },
    { name: "files", maxCount: MAX_GALLERY_FILES }
  ])(req, res, (error) => {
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
