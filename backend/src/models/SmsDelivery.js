import mongoose from "mongoose";

const smsDeliverySchema = new mongoose.Schema(
  {
    notificationId: { type: mongoose.Schema.Types.ObjectId, ref: "Notification", required: true, unique: true },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    actionUrl: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ["QUEUED", "SENDING", "ACCEPTED", "FAILED"], default: "QUEUED", required: true },
    attempts: { type: Number, default: 0, min: 0, required: true },
    nextAttemptAt: { type: Date, default: Date.now, required: true },
    lockedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    providerMessageId: { type: String, trim: true, maxlength: 200, default: null },
    lastError: { type: String, trim: true, maxlength: 300, default: null }
  },
  { timestamps: true }
);

smsDeliverySchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
smsDeliverySchema.index({ status: 1, lockedAt: 1 });

export const SmsDelivery = mongoose.model("SmsDelivery", smsDeliverySchema);
