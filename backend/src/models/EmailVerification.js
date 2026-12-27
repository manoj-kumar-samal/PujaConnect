import mongoose from "mongoose";

const emailVerificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    tokenHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true },
    resendAfter: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, required: true, default: 1 },
    purgeAt: { type: Date, required: true }
  },
  { timestamps: true }
);

emailVerificationSchema.index({ userId: 1 }, { unique: true });
emailVerificationSchema.index({ email: 1 }, { unique: true });
emailVerificationSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const EmailVerification = mongoose.model("EmailVerification", emailVerificationSchema);
