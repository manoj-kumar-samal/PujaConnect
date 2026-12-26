import mongoose from "mongoose";

export const EXPENSE_PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "ONLINE"];
export const EXPENSE_PAYMENT_STATUSES = ["UNPAID", "PARTIALLY_PAID", "PAID"];
export const EXPENSE_APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

export const INITIAL_EXPENSE_CATEGORIES = [
  "Decoration and Lighting",
  "Sound System and DJ",
  "Flowers and Puja Materials",
  "Food and Refreshments",
  "Tent and Stage",
  "Electricity",
  "Transportation",
  "Printing and Banners",
  "Cleaning and Maintenance",
  "Miscellaneous"
];

const paymentSchema = new mongoose.Schema(
  {
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: "Payment amount must be integer paise" }
    },
    paymentMethod: { type: String, enum: EXPENSE_PAYMENT_METHODS, required: true },
    paymentDate: { type: Date, required: true, default: Date.now },
    transactionReference: { type: String, trim: true, maxlength: 200, default: null },
    idempotencyKey: { type: String, trim: true, maxlength: 100, default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    recordedAt: { type: Date, required: true, default: Date.now }
  },
  { _id: true }
);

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

const expenseSchema = new mongoose.Schema(
  {
    expenseNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 2000, default: null },
    category: { type: String, required: true, trim: true, maxlength: 100 },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: "Amount must be integer paise" }
    },
    currency: { type: String, enum: ["INR"], default: "INR", required: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor", default: null },
    paymentMethod: { type: String, enum: EXPENSE_PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: EXPENSE_PAYMENT_STATUSES, default: "UNPAID", required: true },
    approvalStatus: { type: String, enum: EXPENSE_APPROVAL_STATUSES, default: "APPROVED", required: true },
    expenseDate: { type: Date, required: true },
    dueDate: { type: Date, default: null },
    paidAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: "Paid amount must be integer paise" }
    },
    receiptUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
      validate: {
        validator: (value) => {
          if (!value) return true;
          try {
            const url = new URL(value);
            return url.protocol === "https:" &&
              !["localhost", "127.0.0.1", "::1"].includes(url.hostname) &&
              !url.username && !url.password;
          } catch {
            return false;
          }
        },
        message: "Receipt URL must be a safe public HTTPS URL"
      }
    },
    invoiceNumber: { type: String, trim: true, maxlength: 100, default: null },
    transactionReference: { type: String, trim: true, maxlength: 200, default: null },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    rejectedAt: { type: Date, default: null },
    payments: { type: [paymentSchema], default: [] },
    corrections: { type: [correctionSchema], default: [], select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

expenseSchema.index({ category: 1, expenseDate: -1 });
expenseSchema.index({ approvalStatus: 1, paymentStatus: 1, expenseDate: -1 });
expenseSchema.index({ vendorId: 1, expenseDate: -1 });
expenseSchema.index({ expenseNumber: "text", title: "text" });

export const Expense = mongoose.model("Expense", expenseSchema);
