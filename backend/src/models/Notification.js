import mongoose from "mongoose";

export const NOTIFICATION_TYPES = [
  "ANNOUNCEMENT_PUBLISHED",
  "ANNOUNCEMENT_CREATED",
  "EVENT_CREATED",
  "EVENT_PUBLISHED",
  "EVENT_CANCELLED",
  "TASK_ASSIGNED",
  "TASK_REASSIGNED",
  "TASK_UPDATED",
  "TASK_STATUS_CHANGED",
  "TASK_COMPLETED",
  "GALLERY_UPLOAD_SUBMITTED",
  "GALLERY_UPLOAD_APPROVED",
  "GALLERY_UPLOAD_REJECTED",
  "DONATION_SUBMITTED",
  "DONATION_VERIFIED",
  "DONATION_REJECTED",
  "EXPENSE_CREATED",
  "EXPENSE_PAYMENT_RECORDED",
  "EXPENSE_FINANCIAL_CORRECTION",
  "EXPENSE_DELETED",
  "USER_ROLE_CHANGED",
  "USER_ACCOUNT_STATUS_CHANGED"
];

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    relatedEntityType: { type: String, enum: ["Announcement", "Event", "Task", "GalleryUpload", "Donation", "Expense", "User"], required: true },
    relatedEntityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    actionUrl: { type: String, required: true, maxlength: 500 },
    isRead: { type: Boolean, default: false, required: true },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 200 }
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true });

export const Notification = mongoose.model("Notification", notificationSchema);
