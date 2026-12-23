import { z } from "zod";
import { env } from "../config/env.js";
import { createToken } from "../middleware/auth.middleware.js";
import { login, requestPasswordReset, resetPassword, changePassword, createAuthorizedAccount } from "../services/auth.service.js";
import { USER_ROLES, User } from "../models/User.js";
import { AuditLog } from "../models/AuditLog.js";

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
  newPassword: z.string().min(12).max(128)
});
const createSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().email().trim().toLowerCase(),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(12).max(128),
  role: z.enum(USER_ROLES)
});
const manageAccountSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  accountStatus: z.enum(["ACTIVE", "INACTIVE", "LOCKED"]).optional()
});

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

    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ success: false, message: "User not found" });

    if (target._id.equals(req.user._id) && input.role && input.role !== target.role) {
      return res.status(403).json({ success: false, message: "Users cannot change their own role" });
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

    if (target.role === "ADMIN" && input.accountStatus && input.accountStatus !== "ACTIVE") {
      const otherActiveAdmins = await User.countDocuments({
        role: "ADMIN",
        accountStatus: "ACTIVE",
        _id: { $ne: target._id }
      });
      if (otherActiveAdmins === 0) {
        return res.status(403).json({ success: false, message: "The last active administrator cannot be deactivated" });
      }
    }

    if (input.role) target.role = input.role;
    if (input.accountStatus) target.accountStatus = input.accountStatus;
    if (input.accountStatus !== undefined) target.tokenVersion += 1;
    await target.save();

    await AuditLog.create({
      action: "USER_ACCOUNT_UPDATED",
      actorId: req.user._id,
      targetId: target._id,
      details: input,
      ipAddress: req.ip
    });

    res.json({ success: true, data: { user: target.toSafeObject() } });
  } catch (error) {
    next(error);
  }
}

export async function listAccountsController(req, res, next) {
  try {
    const users = await User.find({})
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
