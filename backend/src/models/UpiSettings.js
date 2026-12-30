import mongoose from "mongoose";

const upiSettingsSchema = new mongoose.Schema(
  {
    upiId: { type: String, required: true, trim: true, minlength: 4, maxlength: 255, match: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}@[A-Za-z0-9][A-Za-z0-9.-]{0,62}[A-Za-z0-9]$/ },
    payeeName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120, match: /^[^\u0000-\u001F\u007F]+$/ },
    isActive: { type: Boolean, default: false, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

upiSettingsSchema.index(
  { isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);

export const UpiSettings = mongoose.model("UpiSettings", upiSettingsSchema);
