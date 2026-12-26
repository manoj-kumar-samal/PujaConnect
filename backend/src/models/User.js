import mongoose from "mongoose";
import { ROLE_PERMISSIONS } from "../config/permissions.js";

const roles = ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"];

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254
    },
    phone: { type: String, trim: true, maxlength: 20, default: null },
    profilePhotoUrl: { type: String, trim: true, maxlength: 2048, default: null },
    preferredLanguage: { type: String, enum: ["en", "or"], default: "en" },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: roles, default: "MEMBER", required: true },
    accountStatus: { type: String, enum: ["ACTIVE", "INACTIVE", "LOCKED"], default: "ACTIVE", required: true },
    emailVerified: { type: Boolean, default: false },
    lastLoginAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpiresAt: { type: Date, select: false, default: null },
    passwordChangedAt: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 }
  },
  { timestamps: true }
);

userSchema.index({ role: 1, accountStatus: 1 });

userSchema.methods.toSafeObject = function () {
  const rolePermissions = ROLE_PERMISSIONS[this.role];
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    phone: this.phone,
    profilePhotoUrl: this.profilePhotoUrl || null,
    preferredLanguage: this.preferredLanguage || "en",
    role: this.role,
    accountStatus: this.accountStatus,
    emailVerified: this.emailVerified,
    permissions: rolePermissions === "*" ? ["*"] : [...rolePermissions],
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt
  };
};

export const USER_ROLES = roles;
export const User = mongoose.model("User", userSchema);
