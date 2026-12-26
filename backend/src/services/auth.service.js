import crypto from "node:crypto";
import { env } from "../config/env.js";
import { USER_ROLES, User } from "../models/User.js";
import { Member } from "../models/Member.js";
import { hashPassword, verifyPassword, validatePasswordStrength } from "../utils/password.js";
import { generateMembershipNumber } from "./member.service.js";

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

function normalizePhone(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

export async function login({ email, password }) {
  const user = await User.findOne({ email: normalizeEmail(email) }).select("+passwordHash");
  if (!user) return null;
  if (user.accountStatus !== "ACTIVE" || !USER_ROLES.includes(user.role)) return null;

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

export async function registerPublicAccount({ fullName, email, phone, password }) {
  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 12 characters and include uppercase, lowercase, number and symbol");
    error.statusCode = 400;
    throw error;
  }

  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhone(phone);
  if (await User.exists({ email: normalizedEmail })) {
    const error = new Error("An account with this email already exists");
    error.statusCode = 409;
    throw error;
  }

  let user;
  try {
    user = await User.create({
      fullName,
      email: normalizedEmail,
      phone: normalizedPhone,
      role: "MEMBER",
      accountStatus: "ACTIVE",
      emailVerified: false,
      passwordHash: await hashPassword(password)
    });
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate = new Error("An account with this email already exists");
      duplicate.statusCode = 409;
      throw duplicate;
    }
    throw error;
  }

  try {
    const identity = [{ email: normalizedEmail }];
    if (normalizedPhone) identity.push({ phone: normalizedPhone });
    const existingMember = await Member.findOne({ $or: identity });
    if (existingMember) {
      if (existingMember.linkedUserId && !existingMember.linkedUserId.equals(user._id)) {
        const error = new Error("A member record with this email or phone is already linked to another account");
        error.statusCode = 409;
        throw error;
      }
      existingMember.linkedUserId = user._id;
      await existingMember.save();
    } else {
      await Member.create({
        fullName,
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
        email: normalizedEmail,
        address: "Address pending",
        status: "ACTIVE",
        linkedUserId: user._id,
        joiningDate: new Date(),
        membershipNumber: await generateMembershipNumber(),
        createdBy: user._id,
        updatedBy: user._id
      });
    }
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    if (error?.code === 11000) {
      const duplicate = new Error("A member record with this email or phone already exists");
      duplicate.statusCode = 409;
      throw duplicate;
    }
    throw error;
  }

  return user;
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
