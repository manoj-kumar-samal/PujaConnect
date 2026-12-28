import crypto from "node:crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { USER_ROLES, User } from "../models/User.js";
import { Member } from "../models/Member.js";
import { AuditLog } from "../models/AuditLog.js";
import { hashPassword, verifyPassword, validatePasswordStrength } from "../utils/password.js";
import { generateMembershipNumber } from "./member.service.js";
import {
  consumeRegistrationEmailOtp,
  getRegistrationEmailOtpStatus,
  requestEmailVerification,
  requestRegistrationEmailOtp,
  sendGmailPasswordReset,
  validateRegistrationEmailOtp
} from "./email.service.js";
import { normalizeIndianMobile } from "../utils/phone.js";
import { withVerificationStage } from "../utils/verificationDiagnostics.js";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function maskEmailAddress(email) {
  const [localPart, domain] = normalizeEmail(email).split("@");
  if (!localPart || !domain) return null;
  const lastCharacter = localPart.length > 1 ? localPart.at(-1) : "";
  return `${localPart[0]}****${lastCharacter}@${domain}`;
}

function safePasswordResetDeliveryCode(error) {
  const code = typeof error?.code === "string" ? error.code.toUpperCase() : "";
  const knownCodes = new Set([
    "EMAIL_PROVIDER_DISABLED",
    "GOOGLE_ACCESS_TOKEN_MISSING",
    "GOOGLE_API_ERROR",
    "GMAIL_API_INVALID_RESPONSE",
    "GMAIL_API_ACCEPTANCE_UNCONFIRMED",
    "INVALID_CLIENT",
    "INVALID_GRANT",
    "UNAUTHORIZED_CLIENT",
    "ECONNABORTED",
    "ECONNREFUSED",
    "ECONNRESET",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "ENOTFOUND",
    "EPIPE",
    "ETIMEDOUT",
    "EAI_AGAIN"
  ]);
  if (knownCodes.has(code)) return code;
  return /^GMAIL_API_HTTP_[1-5]\d{2}$/.test(code) ? code : "GOOGLE_API_ERROR";
}

async function withMemberWriteStage(correlationId, stage, operation) {
  try {
    return await withVerificationStage(correlationId, stage, operation);
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const conflict = new Error("An existing member record conflicts with this registration");
    conflict.statusCode = 409;
    conflict.code = "MEMBER_RECORD_CONFLICT";
    throw conflict;
  }
}

function normalizePhone(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return digits ? `+${digits}` : null;
}

async function resumePendingRegistration(user, email, sendRegistrationOtp) {
  let otpStatus = await getRegistrationEmailOtpStatus(user._id, email);
  if (!otpStatus.canVerify && otpStatus.resendAfterSeconds === 0) {
    try {
      const challenge = await sendRegistrationOtp(user._id, email);
      return {
        ...challenge,
        email,
        verificationPending: true,
        otpExpired: false,
        attemptsExhausted: false,
        codeSent: true
      };
    } catch (error) {
      if (error?.statusCode !== 429) throw error;
      otpStatus = await getRegistrationEmailOtpStatus(user._id, email);
    }
  }

  return {
    email,
    verificationPending: true,
    otpExpired: otpStatus.otpExpired,
    attemptsExhausted: otpStatus.attemptsExhausted,
    codeSent: false,
    expiresInSeconds: otpStatus.expiresInSeconds,
    resendAfterSeconds: Math.max(otpStatus.resendAfterSeconds, otpStatus.sendLimitRemainingSeconds)
  };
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
    const error = new Error("Password must be at least 8 characters");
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

  const pendingUser = await User.findOne({
    email: normalizedEmail,
    emailVerified: false,
    accountStatus: "PENDING_VERIFICATION"
  }).select("_id");
  if (pendingUser) {
    return resumePendingRegistration(pendingUser, normalizedEmail, sendRegistrationOtp);
  }

  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 8 characters");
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
      if (error.keyPattern?.email) {
        const concurrentlyCreatedPendingUser = await User.findOne({
          email: normalizedEmail,
          emailVerified: false,
          accountStatus: "PENDING_VERIFICATION"
        }).select("_id");
        if (concurrentlyCreatedPendingUser) {
          return resumePendingRegistration(concurrentlyCreatedPendingUser, normalizedEmail, sendRegistrationOtp);
        }
      }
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

export async function verifyRegistrationOtp(
  { email, otp },
  { correlationId = crypto.randomUUID(), ipAddress = null } = {}
) {
  const normalizedEmail = normalizeEmail(email);
  const verification = await validateRegistrationEmailOtp(normalizedEmail, otp, { correlationId });
  const session = await withVerificationStage(correlationId, "verification.session_start", () =>
    mongoose.startSession()
  );
  try {
    return await withVerificationStage(correlationId, "verification.transaction", () =>
      session.withTransaction(async () => {
        const consumed = await consumeRegistrationEmailOtp(verification, { correlationId, session });
        const user = await withVerificationStage(correlationId, "account.lookup", () =>
          User.findOne({ _id: consumed.userId, email: consumed.email }).session(session)
        );
        await withVerificationStage(correlationId, "account.validate", async () => {
          if (user) return;
          const error = new Error("Account could not be verified");
          error.statusCode = 400;
          error.code = "OTP_ACCOUNT_MISSING";
          throw error;
        });

        const isNewRegistration = user.accountStatus === "PENDING_VERIFICATION";
        if (isNewRegistration) {
          const linkedMember = await withVerificationStage(correlationId, "member.linked_lookup", () =>
            Member.findOne({ linkedUserId: user._id }).session(session)
          );
          if (!linkedMember) {
            const historicalMember = await withVerificationStage(correlationId, "member.historical_lookup", () =>
              Member.findOne({ email: user.email, linkedUserId: null }).session(session)
            );
            if (historicalMember) {
              historicalMember.linkedUserId = user._id;
              historicalMember.updatedBy = user._id;
              await withMemberWriteStage(correlationId, "member.historical_link", () =>
                historicalMember.save({ session })
              );
            } else {
              const joiningDate = new Date();
              const membershipNumber = await withVerificationStage(correlationId, "member.number_generation", () =>
                generateMembershipNumber(joiningDate, { session })
              );
              await withMemberWriteStage(correlationId, "member.create", () =>
                Member.create([{
                  fullName: user.fullName,
                  phone: user.phone,
                  email: user.email,
                  address: "Address pending",
                  status: "ACTIVE",
                  linkedUserId: user._id,
                  joiningDate,
                  membershipNumber,
                  createdBy: user._id,
                  updatedBy: user._id
                }], { session })
              );
            }
          }
          user.accountStatus = "ACTIVE";
        }
        user.emailVerified = true;
        await withVerificationStage(correlationId, "account.update", () => user.save({ session }));

        if (isNewRegistration) {
          await withVerificationStage(correlationId, "registration.audit_log", () =>
            AuditLog.create([{
              action: "USER_PUBLIC_REGISTRATION",
              actorId: user._id,
              targetId: user._id,
              details: {
                role: "MEMBER",
                accountStatus: user.accountStatus,
                phoneProvided: Boolean(user.phone),
                emailVerified: user.emailVerified
              },
              ipAddress
            }], { session })
          );
        }

        return { user, isNewRegistration };
      })
    );
  } finally {
    await withVerificationStage(correlationId, "verification.session_end", () => session.endSession());
  }
}

export async function requestPasswordReset(email, {
  sendEmail = sendGmailPasswordReset,
  config = env
} = {}) {
  const user = await User.findOne({ email: normalizeEmail(email) }).select("+passwordResetTokenHash +passwordResetExpiresAt");
  if (!user) return { emailSent: false, maskedEmail: null };

  const rawToken = crypto.randomBytes(32).toString("hex");
  user.passwordResetTokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresMinutes = config.PASSWORD_RESET_EXPIRES_MINUTES || env.PASSWORD_RESET_EXPIRES_MINUTES;
  user.passwordResetExpiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000);
  await user.save();

  let emailSent = false;
  if (config.EMAIL_PROVIDER === "gmail-api") {
    const resetUrl = new URL("/reset-password", config.PUBLIC_WEBSITE_URL);
    resetUrl.searchParams.set("token", rawToken);
    try {
      const delivery = await sendEmail({ to: user.email, resetUrl: resetUrl.toString(), config });
      if (!delivery?.accepted?.includes(user.email) || delivery.rejected?.length > 0) {
        const error = new Error("Gmail API acceptance was not confirmed");
        error.code = "GMAIL_API_ACCEPTANCE_UNCONFIRMED";
        throw error;
      }
      emailSent = true;
    } catch (error) {
      const errorCode = safePasswordResetDeliveryCode(error);
      const errorClass = typeof error?.constructor?.name === "string" &&
        /^[A-Za-z0-9_]+$/.test(error.constructor.name)
        ? error.constructor.name
        : "Error";
      console.error(JSON.stringify({
        stage: "password_reset.email_delivery",
        outcome: "error",
        errorClass,
        errorCode
      }));
      const deliveryError = new Error("Password reset email could not be sent. Please try again.");
      deliveryError.statusCode = 503;
      deliveryError.code = "PASSWORD_RESET_DELIVERY_FAILED";
      throw deliveryError;
    }
  }

  return {
    emailSent,
    maskedEmail: emailSent ? maskEmailAddress(user.email) : null,
    ...(env.NODE_ENV !== "production" ? { developmentResetToken: rawToken } : {})
  };
}

export async function resetPassword(token, password) {
  if (!validatePasswordStrength(password)) {
    const error = new Error("Password must be at least 8 characters");
    error.statusCode = 400;
    throw error;
  }

  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const passwordHash = await hashPassword(password);
  const user = await User.findOneAndUpdate({
    passwordResetTokenHash: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() }
  }, {
    $set: {
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      passwordChangedAt: new Date()
    },
    $inc: { tokenVersion: 1 }
  }, { returnDocument: "after" });

  if (!user) {
    const error = new Error("Reset token is invalid or expired");
    error.statusCode = 400;
    throw error;
  }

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
    const error = new Error("Password must be at least 8 characters");
    error.statusCode = 400;
    throw error;
  }

  account.passwordHash = await hashPassword(newPassword);
  account.passwordChangedAt = new Date();
  account.tokenVersion += 1;
  await account.save();
  return account;
}
