import crypto from "node:crypto";
import { env } from "../config/env.js";
import { USER_ROLES, User } from "../models/User.js";
import { Member } from "../models/Member.js";
import { hashPassword, verifyPassword, validatePasswordStrength } from "../utils/password.js";
import { generateMembershipNumber } from "./member.service.js";
import {
  consumeRegistrationEmailOtp,
  requestEmailVerification,
  requestRegistrationEmailOtp
} from "./email.service.js";
import { normalizeIndianMobile } from "../utils/phone.js";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function normalizePhone(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

export async function login({ identifier, email, password }) {
  const normalizedPhone = normalizePhone(identifier);
  const query = email
    ? { email: normalizeEmail(email) }
    : normalizedPhone
      ? { phone: normalizedPhone, phoneVerified: true }
      : { email: normalizeEmail(identifier) };
  const user = await User.findOne(query).select("+passwordHash");
  if (!user || !USER_ROLES.includes(user.role)) return null;
  if (!["ACTIVE", "PENDING_VERIFICATION"].includes(user.accountStatus)) return null;

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;
  if (!user.emailVerified) {
    const error = new Error("Verify your email address before signing in");
    error.statusCode = 403;
    error.code = "EMAIL_NOT_VERIFIED";
    throw error;
  }
  if (user.accountStatus !== "ACTIVE") return null;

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

  const user = await User.create({
    fullName,
    email: normalizeEmail(email),
    phone,
    role,
    passwordHash: await hashPassword(password)
  });
  await requestEmailVerification(user._id, user.email);
  return user;
}

export async function registerPublicAccount({ fullName, email, phone, password }, {
  sendRegistrationOtp = requestRegistrationEmailOtp
} = {}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || normalizedEmail.length > 254) {
    const error = new Error("A valid email address is required");
    error.statusCode = 400;
    throw error;
  }
  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 12 characters and include uppercase, lowercase, number and symbol");
    error.statusCode = 400;
    throw error;
  }

  const normalizedPhone = phone ? normalizeIndianMobile(phone) : null;
  if (phone && !normalizedPhone) {
    const error = new Error("Enter a valid Indian mobile number");
    error.statusCode = 400;
    throw error;
  }
  if (await User.exists({ email: normalizedEmail })) {
    const error = new Error("An account with this email already exists");
    error.statusCode = 409;
    throw error;
  }
  if (normalizedPhone && await User.exists({ phone: normalizedPhone })) {
    const error = new Error("An account with this mobile number already exists");
    error.statusCode = 409;
    throw error;
  }

  let user;
  try {
    user = await User.create({
      fullName,
      email: normalizedEmail,
      phone: normalizedPhone,
      phoneVerified: false,
      role: "MEMBER",
      accountStatus: "PENDING_VERIFICATION",
      emailVerified: false,
      passwordHash: await hashPassword(password)
    });
  } catch (error) {
    if (error.code === 11000) {
      const conflict = new Error(error.keyPattern?.phone
        ? "An account with this mobile number already exists"
        : "An account with this email already exists");
      conflict.statusCode = 409;
      throw conflict;
    }
    throw error;
  }
  const verification = await sendRegistrationOtp(user._id, normalizedEmail);
  return { ...verification, email: normalizedEmail };
}

export async function resendRegistrationOtp({ email }, {
  sendRegistrationOtp = requestRegistrationEmailOtp
} = {}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || normalizedEmail.length > 254) {
    const error = new Error("Enter a valid email address");
    error.statusCode = 400;
    throw error;
  }
  const user = await User.findOne({ email: normalizedEmail, emailVerified: false });
  if (!user) return { expiresInSeconds: 300, resendAfterSeconds: 60 };
  return sendRegistrationOtp(user._id, normalizedEmail);
}

export async function verifyRegistrationOtp({ email, otp }) {
  const normalizedEmail = normalizeEmail(email);
  const consumed = await consumeRegistrationEmailOtp(normalizedEmail, otp);
  const user = await User.findOne({ _id: consumed.userId, email: consumed.email });
  if (!user) {
    const error = new Error("Account could not be verified");
    error.statusCode = 400;
    throw error;
  }

  const isNewRegistration = user.accountStatus === "PENDING_VERIFICATION";
  if (isNewRegistration) {
    const linkedMember = await Member.findOne({ linkedUserId: user._id });
    if (!linkedMember) {
      const historicalMember = await Member.findOne({ email: user.email, linkedUserId: null });
      if (historicalMember) {
        historicalMember.linkedUserId = user._id;
        historicalMember.updatedBy = user._id;
        await historicalMember.save();
      } else {
        await Member.create({
          fullName: user.fullName,
          phone: user.phone,
          email: user.email,
          address: "Address pending",
          status: "ACTIVE",
          linkedUserId: user._id,
          joiningDate: new Date(),
          membershipNumber: await generateMembershipNumber(),
          createdBy: user._id,
          updatedBy: user._id
        });
      }
    }
    user.accountStatus = "ACTIVE";
  }
  user.emailVerified = true;
  await user.save();
  return { user, isNewRegistration };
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
