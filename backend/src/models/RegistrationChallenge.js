import mongoose from "mongoose";

const challengeSchema = new mongoose.Schema(
  {
    purpose: { type: String, enum: ["REGISTRATION", "PHONE_CHANGE"], required: true },
    phone: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    fullName: { type: String, trim: true, maxlength: 100, default: null },
    email: { type: String, lowercase: true, trim: true, maxlength: 254, default: null },
    passwordHash: { type: String, select: false, default: null },
    otpHash: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true },
    resendAfter: { type: Date, required: true },
    sendWindowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, required: true, default: 1 },
    attemptsRemaining: { type: Number, required: true, default: 5 },
    purgeAt: { type: Date, required: true }
  },
  { timestamps: true }
);

challengeSchema.index({ purpose: 1, phone: 1 }, { unique: true });
challengeSchema.index({ purpose: 1, userId: 1 }, {
  unique: true,
  partialFilterExpression: { userId: { $type: "objectId" } }
});
challengeSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const RegistrationChallenge = mongoose.model("RegistrationChallenge", challengeSchema);
