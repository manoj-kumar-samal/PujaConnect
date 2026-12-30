import mongoose from "mongoose";

export const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "ONLINE"];
export const PAYMENT_STATUSES = ["PENDING", "VERIFIED", "REJECTED", "REFUNDED"];
export const DONATION_PURPOSES = ["GENERAL", "SARASWATI_PUJA_2027", "OTHER"];

function normalizePhone(value) {
  if (!value) return null;
  let digits = String(value).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

const correctionSchema = new mongoose.Schema(
  {
    previousAmountPaise: { type: Number, required: true },
    correctedAmountPaise: { type: Number, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    correctedAt: { type: Date, required: true, default: Date.now }
  },
  { _id: false }
);

const donationSchema = new mongoose.Schema(
  {
    donationNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    receiptNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    donorName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    donorPhone: {
      type: String,
      trim: true,
      default: null,
      set: normalizePhone,
      validate: {
        validator: (value) => !value || /^\+[0-9]{10,15}$/.test(value),
        message: "Phone number must contain 10 to 15 digits"
      }
    },
    donorEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: null,
      set: (value) => value?.trim() || null
    },
    donorAddress: { type: String, trim: true, maxlength: 500, default: null, select: false },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
      validate: { validator: Number.isInteger, message: "Amount must be an integer in paise" }
    },
    currency: { type: String, enum: ["INR"], default: "INR", required: true },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "PENDING", required: true },
    transactionReference: { type: String, trim: true, maxlength: 200, default: null },
    bankAccountId: { type: mongoose.Schema.Types.ObjectId, ref: "CommitteeBankAccount", default: null },
    bankAccountSnapshot: {
      accountHolderName: { type: String, trim: true, maxlength: 120, default: null },
      bankName: { type: String, trim: true, maxlength: 120, default: null },
      accountNumber: { type: String, trim: true, maxlength: 34, default: null },
      ifscCode: { type: String, trim: true, uppercase: true, maxlength: 11, default: null },
      branchName: { type: String, trim: true, maxlength: 120, default: null }
    },
    donorMemberId: { type: mongoose.Schema.Types.ObjectId, ref: "Member", default: null },
    donorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    submissionSource: { type: String, enum: ["ADMIN", "TREASURER", "PUBLIC_UPI", "PUBLIC_BANK_TRANSFER"], default: "ADMIN" },
    donationDate: { type: Date, required: true },
    purpose: { type: String, enum: DONATION_PURPOSES, default: "GENERAL", required: true },
    notes: { type: String, trim: true, maxlength: 2000, default: null, select: false },
    verificationStatus: { type: String, enum: ["PENDING", "VERIFIED", "REJECTED", "REFUNDED"], default: "PENDING", required: true },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    verifiedAt: { type: Date, default: null },
    receiptPdf: { type: Buffer, default: undefined, select: false },
    receiptIssuedAt: { type: Date, default: null },
    receiptEmailStatus: { type: String, enum: ["NOT_APPLICABLE", "PENDING", "SENDING", "SENT", "FAILED"], default: "PENDING" },
    receiptEmailSentAt: { type: Date, default: null },
    receiptEmailClaimedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    refundedAt: { type: Date, default: null },
    refundReason: { type: String, trim: true, maxlength: 500, default: null },
    refundedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    corrections: { type: [correctionSchema], default: [], select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

donationSchema.index({ donorPhone: 1 });
donationSchema.index({ paymentStatus: 1, donationDate: -1 });
donationSchema.index({ paymentMethod: 1, donationDate: -1 });
donationSchema.index({ donorName: "text", receiptNumber: "text", donorPhone: "text" });
donationSchema.index(
  { transactionReference: 1 },
  { unique: true, partialFilterExpression: { transactionReference: { $type: "string" } } }
);

export const Donation = mongoose.model("Donation", donationSchema);
