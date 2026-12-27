import crypto from "node:crypto";
import { env } from "../config/env.js";
import { USER_ROLES, User } from "../models/User.js";
import { Member } from "../models/Member.js";
import { RegistrationChallenge } from "../models/RegistrationChallenge.js";
import { EmailVerification } from "../models/EmailVerification.js";
import { hashPassword, verifyPassword, validatePasswordStrength } from "../utils/password.js";
import { generateMembershipNumber } from "./member.service.js";
import { sendMsg91Otp, isOtpSmsConfigured } from "./sms.service.js";

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

function normalizePhone(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

function normalizeOtpSecret() {
  return env.OTP_HASH_SECRET || "development-only-otp-secret-change-before-production";
}

function hashOtp(otp) {
  return crypto.createHmac("sha256", normalizeOtpSecret()).update(String(otp)).digest("hex");
}

function randomOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

async function sendRegistrationOtp(challenge, phone) {
  if (!isOtpSmsConfigured(env)) {
    const error = new Error("Mobile OTP provider is not configured");
    error.statusCode = 503;
    throw error;
  }
  const otp = randomOtp();
  challenge.otpHash = hashOtp(otp);
  challenge.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await sendMsg91Otp({
    authKey: env.MSG91_AUTH_KEY,
    flowId: env.MSG91_OTP_FLOW_ID,
    phone,
    otp
  });
  return otp;
}

export async function login({ identifier, email, password }) {
  const normalizedPhone = normalizePhone(identifier);
  const query = email
    ? { email: normalizeEmail(email) }
    : normalizedPhone
      ? { phone: normalizedPhone, phoneVerified: true }
      : { email: normalizeEmail(identifier) };
  const user = await User.findOne(query).select("+passwordHash");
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
  if (!phone) {
    const error = new Error("A mobile number is required");
    error.statusCode = 400;
    throw error;
  }
  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 12 characters and include uppercase, lowercase, number and symbol");
    error.statusCode = 400;
    throw error;
  }

  const normalizedEmail = email ? normalizeEmail(email) : null;
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    const error = new Error("Enter a valid Indian mobile number");
    error.statusCode = 400;
    throw error;
  }
  if (normalizedEmail && await User.exists({ email: normalizedEmail })) {
    const error = new Error("An account with this email already exists");
    error.statusCode = 409;
    throw error;
  }
  if (await User.exists({ phone: normalizedPhone, phoneVerified: true })) {
    const error = new Error("An account with this mobile number already exists");
    error.statusCode = 409;
    throw error;
  }

  const now = new Date();
  let challenge = await RegistrationChallenge.findOne({ purpose: "REGISTRATION", phone: normalizedPhone });
  if (challenge) {
    if (challenge.resendAfter > now) {
      const error = new Error("Please wait before requesting another OTP");
      error.statusCode = 429;
      throw error;
    }
    if (challenge.sendCount >= 5 && challenge.sendWindowStartedAt > new Date(Date.now() - 15 * 60 * 1000)) {
      const error = new Error("Too many OTP requests. Try again later.");
      error.statusCode = 429;
      throw error;
    }
  } else {
    challenge = new RegistrationChallenge({
      purpose: "REGISTRATION",
      phone: normalizedPhone,
      fullName,
      email: normalizedEmail,
      passwordHash: await hashPassword(password),
      otpHash: hashOtp("000000"),
      expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
      resendAfter: new Date(now.getTime() + 60 * 1000),
      sendWindowStartedAt: now,
      sendCount: 0,
      attemptsRemaining: 5,
      purgeAt: new Date(now.getTime() + 30 * 60 * 1000)
    });
  }
  challenge.fullName = fullName;
  challenge.email = normalizedEmail;
  challenge.passwordHash = await hashPassword(password);
  challenge.attemptsRemaining = 5;
  challenge.resendAfter = new Date(now.getTime() + 60 * 1000);
  if (challenge.sendCount >= 5) challenge.sendWindowStartedAt = now;
  challenge.sendCount = challenge.sendWindowStartedAt > new Date(Date.now() - 15 * 60 * 1000)
    ? challenge.sendCount + 1
    : 1;
  challenge.sendWindowStartedAt = challenge.sendCount === 1 ? now : challenge.sendWindowStartedAt;
  challenge.purgeAt = new Date(now.getTime() + 30 * 60 * 1000);
  await sendRegistrationOtp(challenge, normalizedPhone);
  await challenge.save();
  return { challengeId: challenge._id.toString(), expiresInSeconds: 300 };
}

export async function resendRegistrationOtp({ phone }) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    const error = new Error("Enter a valid Indian mobile number");
    error.statusCode = 400;
    throw error;
  }
  const challenge = await RegistrationChallenge.findOne({ purpose: "REGISTRATION", phone: normalizedPhone }).select("+otpHash +passwordHash");
  if (!challenge) {
    const error = new Error("Registration challenge not found");
    error.statusCode = 404;
    throw error;
  }
  if (challenge.resendAfter > new Date()) {
    const error = new Error("Please wait before requesting another OTP");
    error.statusCode = 429;
    throw error;
  }
  if (challenge.sendCount >= 5 && challenge.sendWindowStartedAt > new Date(Date.now() - 15 * 60 * 1000)) {
    const error = new Error("Too many OTP requests. Try again later.");
    error.statusCode = 429;
    throw error;
  }
  const now = new Date();
  challenge.resendAfter = new Date(now.getTime() + 60 * 1000);
  challenge.sendCount = challenge.sendWindowStartedAt > new Date(Date.now() - 15 * 60 * 1000)
    ? challenge.sendCount + 1
    : 1;
  if (challenge.sendCount === 1) challenge.sendWindowStartedAt = now;
  await sendRegistrationOtp(challenge, normalizedPhone);
  await challenge.save();
  return { expiresInSeconds: 300 };
}

export async function verifyRegistrationOtp({ phone, otp }) {
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone || !/^\d{6}$/.test(String(otp))) {
    const error = new Error("Invalid mobile number or OTP");
    error.statusCode = 400;
    throw error;
  }
  const challenge = await RegistrationChallenge.findOne({ purpose: "REGISTRATION", phone: normalizedPhone }).select("+otpHash +passwordHash");
  if (!challenge) {
    const error = new Error("Registration challenge not found or expired");
    error.statusCode = 400;
    throw error;
  }
  if (challenge.expiresAt <= new Date()) {
    await RegistrationChallenge.deleteOne({ _id: challenge._id });
    const error = new Error("OTP has expired");
    error.statusCode = 400;
    throw error;
  }
  if (challenge.attemptsRemaining <= 0) {
    const error = new Error("Maximum OTP attempts exceeded");
    error.statusCode = 429;
    throw error;
  }
  if (challenge.otpHash !== hashOtp(String(otp))) {
    challenge.attemptsRemaining -= 1;
    await challenge.save();
    const error = new Error(`Invalid OTP. ${challenge.attemptsRemaining} attempts remaining`);
    error.statusCode = 400;
    throw error;
  }

  if (challenge.email && await User.exists({ email: challenge.email })) {
    const error = new Error("An account with this email already exists");
    error.statusCode = 409;
    throw error;
  }
  if (await User.exists({ phone: normalizedPhone, phoneVerified: true })) {
    const error = new Error("An account with this mobile number already exists");
    error.statusCode = 409;
    throw error;
  }

  const user = await User.create({
    fullName: challenge.fullName,
    email: challenge.email || null,
    phone: normalizedPhone,
    phoneVerified: true,
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: false,
    passwordHash: challenge.passwordHash
  });
  await Member.create({
    fullName: challenge.fullName,
    phone: normalizedPhone,
    ...(challenge.email ? { email: challenge.email } : {}),
    address: "Address pending",
    status: "ACTIVE",
    linkedUserId: user._id,
    joiningDate: new Date(),
    membershipNumber: await generateMembershipNumber(),
    createdBy: user._id,
    updatedBy: user._id
  });
  await RegistrationChallenge.deleteOne({ _id: challenge._id });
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
