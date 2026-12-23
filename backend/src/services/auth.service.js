import crypto from "node:crypto";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { hashPassword, verifyPassword, validatePasswordStrength } from "../utils/password.js";

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

export async function login({ email, password }) {
  const user = await User.findOne({ email: normalizeEmail(email) }).select("+passwordHash");
  if (!user) return null;
  if (user.accountStatus !== "ACTIVE") return null;

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;

  user.lastLoginAt = new Date();
  await user.save();
  return user;
}

export async function createAuthorizedAccount({ fullName, email, phone, password, role, creator }) {
  if (creator.role !== "ADMIN") {
    const error = new Error("Only an administrator may create accounts");
    error.statusCode = 403;
    throw error;
  }

  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 12 characters and include uppercase, lowercase, number and symbol");
    error.statusCode = 400;
    throw error;
  }

  const existing = await User.findOne({ email: normalizeEmail(email) });
  if (existing) {
    const error = new Error("An account with this email already exists");
    error.statusCode = 409;
    throw error;
  }

  return User.create({
    fullName,
    email: normalizeEmail(email),
    phone,
    role,
    passwordHash: await hashPassword(password)
  });
}

export async function requestPasswordReset(email) {
  const user = await User.findOne({ email: normalizeEmail(email) }).select("+passwordResetTokenHash +passwordResetExpiresAt");
  if (!user) return null;

  const rawToken = crypto.randomBytes(32).toString("hex");
  user.passwordResetTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  user.passwordResetExpiresAt = new Date(Date.now() + env.PASSWORD_RESET_EXPIRES_MINUTES * 60 * 1000);
  await user.save();
  return env.NODE_ENV === "production" ? null : rawToken;
}

export async function resetPassword(token, password) {
  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 12 characters and include uppercase, lowercase, number and symbol");
    error.statusCode = 400;
    throw error;
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() }
  }).select("+passwordResetTokenHash +passwordResetExpiresAt");

  if (!user) {
    const error = new Error("Reset token is invalid or expired");
    error.statusCode = 400;
    throw error;
  }

  user.passwordHash = await hashPassword(password);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.passwordChangedAt = new Date();
  user.tokenVersion += 1;
  await user.save();
  return user;
}

export async function changePassword(user, currentPassword, newPassword) {
  const account = await User.findById(user._id).select("+passwordHash");
  if (!(await verifyPassword(currentPassword, account.passwordHash))) {
    const error = new Error("Current password is incorrect");
    error.statusCode = 400;
    throw error;
  }
  if (!validatePasswordStrength(newPassword)) {
    const error = new Error("Password must be at least 12 characters and include uppercase, lowercase, number and symbol");
    error.statusCode = 400;
    throw error;
  }

  account.passwordHash = await hashPassword(newPassword);
  account.passwordChangedAt = new Date();
  account.tokenVersion += 1;
  await account.save();
  return account;
}
