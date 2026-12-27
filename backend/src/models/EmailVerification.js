import mongoose from "mongoose";

const emailVerificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    purpose: { type: String, enum: ["EMAIL_CHANGE", "REGISTRATION"], default: "EMAIL_CHANGE", required: true },
    method: { type: String, enum: ["LINK", "OTP"], default: "LINK", required: true },
    tokenHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true },
    resendAfter: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, required: true, default: 1 },
    attemptsRemaining: { type: Number, min: 0, max: 5, default: 5, required: true },
    purgeAt: { type: Date, required: true }
  },
  { timestamps: true }
);

emailVerificationSchema.index({ userId: 1 }, { unique: true });
emailVerificationSchema.index({ email: 1 }, { unique: true });
emailVerificationSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const EmailVerification = mongoose.model("EmailVerification", emailVerificationSchema);
