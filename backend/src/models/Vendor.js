import mongoose from "mongoose";

function normalizePhone(value) {
  if (!value) return null;
  let digits = String(value).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

const vendorSchema = new mongoose.Schema(
  {
    vendorName: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    contactPerson: { type: String, trim: true, maxlength: 100, default: null },
    phoneNumber: {
      type: String,
      trim: true,
      default: null,
      set: normalizePhone,
      validate: { validator: (value) => !value || /^\+[0-9]{10,15}$/.test(value), message: "Invalid phone number" }
    },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },
    address: { type: String, trim: true, maxlength: 500, default: null, select: false },
    businessType: { type: String, trim: true, maxlength: 100, default: null },
    notes: { type: String, trim: true, maxlength: 2000, default: null, select: false },
    isActive: { type: Boolean, default: true, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

vendorSchema.index({ vendorName: "text", contactPerson: "text", phoneNumber: "text" });
vendorSchema.index({ isActive: 1, vendorName: 1 });

export const Vendor = mongoose.model("Vendor", vendorSchema);
