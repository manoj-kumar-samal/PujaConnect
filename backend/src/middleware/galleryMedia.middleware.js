import mongoose from "mongoose";
import { authenticate, authorizePermissions } from "./auth.middleware.js";

function collection() {
  return mongoose.connection.db.collection("gallery_uploads");
}

export async function protectGalleryMedia(req, res, next) {
  try {
    const item = await collection().findOne({ storedName: req.params.storedName });
    if (!item) return res.status(404).json({ success: false, message: "Gallery file not found" });
    if (item.status === "APPROVED") return next();

    authenticate(req, res, (authError) => {
      if (authError) return next(authError);
      authorizePermissions("gallery.view")(req, res, (permissionError) => {
        if (permissionError) return next(permissionError);
        const isReviewer = req.user.role === "ADMIN" || req.user.role === "SECRETARY";
        if (!isReviewer && item.uploaderId.toString() !== req.user._id.toString()) {
          return res.status(403).json({ success: false, message: "You cannot view this pending gallery file" });
        }
        next();
      });
    });
  } catch (error) {
    next(error);
  }
}
