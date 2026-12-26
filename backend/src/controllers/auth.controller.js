import { z } from "zod";
import mongoose from "mongoose";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "../config/env.js";
import { createToken } from "../middleware/auth.middleware.js";
import { login, requestPasswordReset, resetPassword, changePassword, createAuthorizedAccount, registerPublicAccount } from "../services/auth.service.js";
import { USER_ROLES, User } from "../models/User.js";
import { AuditLog } from "../models/AuditLog.js";
import { Member } from "../models/Member.js";

const loginSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(1).max(128)
});
const resetSchema = z.object({
  token: z.string().min(32).max(128),
  password: z.string().min(12).max(128)
});
const changeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(12).max(128),
  confirmPassword: z.string().min(1).max(128).optional()
}).strict().refine((input) => input.confirmPassword === undefined || input.confirmPassword === input.newPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"]
});
const createSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().trim().toLowerCase(),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(12).max(128),
  role: z.enum(USER_ROLES)
});
const phoneSchema = z.string().trim().min(10).max(20).regex(/^\+?[0-9][0-9\s()-]*$/, "Invalid phone number");
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().trim().toLowerCase(),
  phone: z.union([phoneSchema, z.literal("")]).optional().transform((value) => value || null),
  password: z.string().min(1).max(128),
  confirmPassword: z.string().min(1).max(128)
}).strict().refine((input) => input.password === input.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"]
});
const manageAccountSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  accountStatus: z.enum(["ACTIVE", "INACTIVE", "LOCKED"]).optional()
}).strict();

function validate(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const error = new Error("Invalid request");
    error.statusCode = 400;
    error.details = result.error.flatten();
    throw error;
  }
  return result.data;
}

function setAuthCookie(res, token) {
  res.cookie("pujaconnect_auth", token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE === "true",
    sameSite: env.COOKIE_SAME_SITE,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/"
  });
}

export async function loginController(req, res, next) {
  try {
    const input = validate(loginSchema, req.body);
    const user = await login(input);
    if (!user) return res.status(401).json({ success: false, message: "Email or password is incorrect" });
    const token = createToken(user);
    setAuthCookie(res, token);
    res.json({ success: true, data: { user: user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function registerController(req, res, next) {
  try {
    const input = validate(registerSchema, req.body);
    const user = await registerPublicAccount(input);
    await AuditLog.create({
      action: "USER_PUBLIC_REGISTRATION",
      actorId: user._id,
      targetId: user._id,
      details: { role: "MEMBER", accountStatus: user.accountStatus, emailVerified: user.emailVerified },
      ipAddress: req.ip
    });
    res.status(201).json({ success: true, data: { user: user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export function logoutController(req, res) {
  res.clearCookie("pujaconnect_auth", {
    httpOnly: true,
    secure: env.COOKIE_SECURE === "true",
    sameSite: env.COOKIE_SAME_SITE,
    path: "/"
  });
  res.json({ success: true, message: "Logged out" });
}

export function meController(req, res) {
  res.json({ success: true, data: { user: req.user.toSafeObject() } });
}

export async function updateProfileController(req, res, next) {
  try {
    const input = validate(z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      phone: z.union([phoneSchema, z.literal(""), z.null()]).optional().transform((value) => value || null),
      profilePhotoUrl: z.union([
        z.string().url().refine((value) => new URL(value).protocol === "https:", "Profile photo URL must use HTTPS"),
        z.literal(""),
        z.null()
      ]).optional().transform((value) => value || null)
    }).strict().refine((value) => Object.keys(value).length > 0, "At least one profile field is required"), req.body);

    if (input.fullName !== undefined) req.user.fullName = input.fullName;
    if (input.phone !== undefined) req.user.phone = input.phone;
    if (input.profilePhotoUrl !== undefined) req.user.profilePhotoUrl = input.profilePhotoUrl;
    await req.user.save();

    const linkedMember = await Member.findOne({ linkedUserId: req.user._id });
    if (linkedMember) {
      if (input.fullName !== undefined) linkedMember.fullName = input.fullName;
      if (input.phone !== undefined) linkedMember.phone = input.phone;
      if (input.profilePhotoUrl !== undefined) linkedMember.profilePhotoUrl = input.profilePhotoUrl;
      linkedMember.updatedBy = req.user._id;
      await linkedMember.save();
    }
    res.json({ success: true, message: "Profile updated", data: { user: req.user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function uploadProfilePhotoController(req, res, next) {
  try {
    if (!req.file) {
      const error = new Error("A profile photo is required");
      error.statusCode = 400;
      throw error;
    }
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(req.file.mimetype)) {
      const error = new Error("Only JPEG, PNG and WebP images are allowed");
      error.statusCode = 400;
      throw error;
    }
    if (req.file.size > 5 * 1024 * 1024) {
      const error = new Error("Profile photo must be 5 MB or smaller");
      error.statusCode = 400;
      throw error;
    }
    const extensionByMimeType = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp"
    };
    const extension = extensionByMimeType[req.file.mimetype];
    const directory = path.join(process.cwd(), "uploads", "profiles");
    const fileName = `${req.user._id.toString()}-${Date.now()}-${crypto.randomBytes(8).toString("hex")}${extension}`;
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, fileName), req.file.buffer);

    const oldUrl = req.user.profilePhotoUrl;
    req.user.profilePhotoUrl = `/uploads/profiles/${fileName}`;
    await req.user.save();
    const linkedMember = await Member.findOne({ linkedUserId: req.user._id });
    if (linkedMember) {
      linkedMember.profilePhotoUrl = req.user.profilePhotoUrl;
      linkedMember.updatedBy = req.user._id;
      await linkedMember.save();
    }
    if (oldUrl?.startsWith("/uploads/profiles/")) {
      await fs.unlink(path.join(process.cwd(), oldUrl.replace(/^\//, ""))).catch(() => {});
    }
    res.json({ success: true, message: "Profile photo updated", data: { user: req.user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function removeProfilePhotoController(req, res, next) {
  try {
    const oldUrl = req.user.profilePhotoUrl;
    req.user.profilePhotoUrl = null;
    await req.user.save();
    const linkedMember = await Member.findOne({ linkedUserId: req.user._id });
    if (linkedMember) {
      linkedMember.profilePhotoUrl = null;
      linkedMember.updatedBy = req.user._id;
      await linkedMember.save();
    }
    if (oldUrl?.startsWith("/uploads/profiles/")) {
      await fs.unlink(path.join(process.cwd(), oldUrl.replace(/^\//, ""))).catch(() => {});
    }
    res.json({ success: true, message: "Profile photo removed", data: { user: req.user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function updateLanguagePreferenceController(req, res, next) {
  try {
    const input = validate(z.object({ preferredLanguage: z.enum(["en", "or"]) }).strict(), req.body);
    req.user.preferredLanguage = input.preferredLanguage;
    await req.user.save();
    res.json({ success: true, data: { preferredLanguage: req.user.preferredLanguage } });
  } catch (error) {
    next(error);
  }
}

export async function forgotPasswordController(req, res, next) {
  try {
    const input = validate(z.object({ email: z.string().email().trim().toLowerCase() }), req.body);
    const developmentToken = await requestPasswordReset(input.email);
    res.json({
      success: true,
      message: "If the account exists, password reset instructions have been prepared.",
      ...(env.NODE_ENV !== "production" && developmentToken ? { developmentResetToken: developmentToken } : {})
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPasswordController(req, res, next) {
  try {
    const input = validate(resetSchema, req.body);
    const user = await resetPassword(input.token, input.password);
    res.clearCookie("pujaconnect_auth", {
      httpOnly: true,
      secure: env.COOKIE_SECURE === "true",
      sameSite: env.COOKIE_SAME_SITE,
      path: "/"
    });
    res.json({ success: true, message: "Password reset successful", data: { user: user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function changePasswordController(req, res, next) {
  try {
    const input = validate(changeSchema, req.body);
    const user = await changePassword(req.user, input.currentPassword, input.newPassword);
    res.clearCookie("pujaconnect_auth", {
      httpOnly: true,
      secure: env.COOKIE_SECURE === "true",
      sameSite: env.COOKIE_SAME_SITE,
      path: "/"
    });
    res.json({ success: true, message: "Password changed. Please log in again.", data: { user: user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function createAccountController(req, res, next) {
  try {
    const input = validate(createSchema, req.body);
    const user = await createAuthorizedAccount({ ...input, creator: req.user });
    await AuditLog.create({
      action: "USER_ACCOUNT_CREATED",
      actorId: req.user._id,
      targetId: user._id,
      details: { role: input.role, accountStatus: user.accountStatus },
      ipAddress: req.ip
    });
    res.status(201).json({ success: true, data: { user: user.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function updateAccountController(req, res, next) {
  try {
    const input = validate(manageAccountSchema, req.body);
    if (!input.role && !input.accountStatus) {
      return res.status(400).json({ success: false, message: "Role or account status is required" });
    }

    let target = await User.findById(req.params.userId);
    if (!target) {
      const member = mongoose.isValidObjectId(req.params.userId)
        ? await Member.findById(req.params.userId).select("linkedUserId")
        : null;
      if (member?.linkedUserId) target = await User.findById(member.linkedUserId);
    }
    if (!target) return res.status(404).json({ success: false, message: "User not found" });

    if (target._id.equals(req.user._id) && input.role && input.role !== target.role) {
      return res.status(403).json({ success: false, message: "Users cannot change their own role" });
    }

    if (input.role && input.role !== target.role) {
      const committeeRoleChange = ["MEMBER", "TREASURER", "SECRETARY"].includes(target.role)
        && ["MEMBER", "TREASURER", "SECRETARY"].includes(input.role);
      const validAdminDemotion = target.role === "ADMIN" && input.role !== "ADMIN";
      if (!committeeRoleChange && !validAdminDemotion) {
        return res.status(403).json({ success: false, message: "This role change is not allowed" });
      }
    }

    if (target.role === "ADMIN" && input.role !== undefined && input.role !== "ADMIN") {
      const otherActiveAdmins = await User.countDocuments({
        role: "ADMIN",
        accountStatus: "ACTIVE",
        _id: { $ne: target._id }
      });
      if (otherActiveAdmins === 0) {
        return res.status(403).json({ success: false, message: "The last active administrator cannot be demoted" });
      }
    }

    if (target.role === "ADMIN" && target.accountStatus === "ACTIVE" && input.accountStatus && input.accountStatus !== "ACTIVE") {
      const otherActiveAdmins = await User.countDocuments({
        role: "ADMIN",
        accountStatus: "ACTIVE",
        _id: { $ne: target._id }
      });
      if (otherActiveAdmins === 0) {
        return res.status(403).json({ success: false, message: "The last active administrator cannot be deactivated" });
      }
    }

    const before = { role: target.role, accountStatus: target.accountStatus };
    let roleUpdate = null;
    if (input.role && input.role !== target.role) {
      roleUpdate = input.role;
    }
    if (input.accountStatus) target.accountStatus = input.accountStatus;
    if (roleUpdate) target.tokenVersion += 1;
    if (input.accountStatus !== undefined) target.tokenVersion += 1;

    const updateFields = {};
    if (roleUpdate) updateFields.role = roleUpdate;
    if (input.accountStatus !== undefined) updateFields.accountStatus = input.accountStatus;
    if (roleUpdate || input.accountStatus !== undefined) updateFields.tokenVersion = target.tokenVersion;

    if (Object.keys(updateFields).length > 0) {
      const updateResult = await User.updateOne(
        { _id: target._id },
        { $set: updateFields }
      );
      console.log("[role-update]", {
        targetMemberId: req.params.userId,
        linkedUserId: target._id.toString(),
        requestedRole: input.role || null,
        matchedCount: updateResult.matchedCount,
        modifiedCount: updateResult.modifiedCount
      });
      if (updateResult.matchedCount !== 1 || (roleUpdate && updateResult.modifiedCount !== 1)) {
        return res.status(500).json({ success: false, message: "User role update did not persist" });
      }
    }

    const persistedTarget = await User.findById(target._id);
    if (!persistedTarget) return res.status(404).json({ success: false, message: "Updated user could not be reloaded" });
    if (input.role && persistedTarget.role !== input.role) {
      return res.status(500).json({ success: false, message: "Role update could not be persisted" });
    }

    await AuditLog.create({
      action: "USER_ACCOUNT_UPDATED",
      actorId: req.user._id,
      targetId: target._id,
      details: {
        before,
        after: { role: persistedTarget.role, accountStatus: persistedTarget.accountStatus },
        changes: input
      },
      ipAddress: req.ip
    });

    res.json({ success: true, data: { user: persistedTarget.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function listAccountsController(req, res, next) {
  try {
    const query = z.object({
      search: z.string().trim().max(100).optional()
    }).safeParse(req.query);
    if (!query.success) {
      const error = new Error("Invalid query parameters");
      error.statusCode = 400;
      error.details = query.error.flatten();
      throw error;
    }
    const filter = {};
    if (query.data.search) {
      const escaped = query.data.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { fullName: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } }
      ];
    }
    const users = await User.find(filter)
      .sort({ createdAt: -1 })
      .select("fullName email phone role accountStatus emailVerified lastLoginAt createdAt");
    res.json({ success: true, data: { users: users.map((user) => user.toSafeObject()) } });
  } catch (error) {
    next(error);
  }
}

export async function listAuditLogsController(req, res, next) {
  try {
    const logs = await AuditLog.find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("actorId", "fullName email")
      .populate("targetId", "fullName email");
    res.json({ success: true, data: { logs } });
  } catch (error) {
    next(error);
  }
}
