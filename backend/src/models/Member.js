import mongoose from "mongoose";

export const MEMBERSHIP_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"];

function normalizePhone(value) {
  if (!value) return null;
  let digits = String(value).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

const memberSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    membershipNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    phone: {
      type: String,
      required: false,
      set: normalizePhone,
      trim: true,
      validate: {
        validator: (value) => !value || /^\+[0-9]{10,15}$/.test(value),
        message: "Phone number must contain 10 to 15 digits"
      }
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      maxlength: 254,
      default: null,
      set: (value) => value?.trim() || null
    },
    address: { type: String, required: true, trim: true, minlength: 5, maxlength: 500 },
    profilePhotoUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
      validate: {
        validator: (value) => !value || /^https:\/\/.+/i.test(value) || /^\/uploads\/profiles\/[^/]+$/i.test(value),
        message: "Profile photo URL must use HTTPS or an uploaded profile path"
      }
    },
    profilePhotoProvider: { type: String, enum: ["LOCAL", "CLOUDINARY"], default: null },
    profilePhotoPublicId: { type: String, trim: true, maxlength: 500, default: null },
    gender: { type: String, enum: ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY", null], default: null },
    dateOfBirth: { type: Date, default: null },
    joiningDate: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: "ACTIVE", required: true },
    linkedUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    emergencyContactName: { type: String, trim: true, maxlength: 100, default: null },
    emergencyContactPhone: {
      type: String,
      trim: true,
      default: null,
      set: normalizePhone,
      validate: {
        validator: (value) => !value || /^\+[0-9]{10,15}$/.test(value),
        message: "Emergency contact phone must contain 10 to 15 digits"
      }
    },
    notes: { type: String, trim: true, maxlength: 2000, default: null, select: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

memberSchema.index({ status: 1, joiningDate: -1 });
memberSchema.index({ fullName: "text", membershipNumber: "text", phone: "text" });
memberSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: "string" } } });
memberSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
memberSchema.index({ linkedUserId: 1 }, { unique: true, partialFilterExpression: { linkedUserId: { $type: "objectId" } } });

export const Member = mongoose.model("Member", memberSchema);
