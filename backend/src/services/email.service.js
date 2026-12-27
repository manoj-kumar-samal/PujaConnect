import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import { EmailVerification } from "../models/EmailVerification.js";
import { User } from "../models/User.js";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashRegistrationOtp(otp) {
  const secret = env.OTP_HASH_SECRET || "development-only-otp-secret-change-before-production";
  return crypto.createHmac("sha256", secret).update(String(otp)).digest("hex");
}

function safeSmtpCode(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : "SMTP_ERROR";
}

function makeDeliveryError(code) {
  const error = new Error("Verification email could not be sent. Please try again.");
  error.statusCode = 503;
  error.code = code;
  return error;
}

export function isEmailConfigured(config = env) {
  return config.EMAIL_PROVIDER === "gmail" &&
    Boolean(config.GMAIL_SMTP_USER) &&
    Boolean(config.GMAIL_SMTP_APP_PASSWORD) &&
    Boolean(config.EMAIL_FROM_ADDRESS);
}

export async function sendTransactionalEmail({
  to,
  subject,
  text,
  html,
  config = env,
  transportFactory = nodemailer.createTransport
}) {
  if (!isEmailConfigured(config)) {
    const error = new Error("Gmail SMTP is not configured");
    error.statusCode = 503;
    throw error;
  }
  const transport = transportFactory({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: {
      user: config.GMAIL_SMTP_USER,
      pass: config.GMAIL_SMTP_APP_PASSWORD
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000
  });
  try {
    return await transport.sendMail({
      from: config.EMAIL_FROM_ADDRESS,
      to,
      subject,
      text,
      html
    });
  } finally {
    transport.close?.();
  }
}

export async function sendGmailVerificationEmail({
  to,
  verificationUrl,
  config = env,
  transportFactory = nodemailer.createTransport
}) {
  return sendTransactionalEmail({
    to,
    subject: "Verify your PujaConnect email",
    text: `Verify your PujaConnect email using this link: ${verificationUrl}\n\nThis link expires in 30 minutes.`,
    html: `<p>Verify your PujaConnect email by <a href="${verificationUrl}">using this secure link</a>.</p><p>This link expires in 30 minutes.</p>`,
    config,
    transportFactory
  });
}

export async function sendGmailRegistrationOtp({
  to,
  otp,
  config = env,
  transportFactory = nodemailer.createTransport
}) {
  return sendTransactionalEmail({
    to,
    subject: "Your PujaConnect verification code",
    text: `Your PujaConnect verification code is ${otp}. It expires in 5 minutes.`,
    html: `<p>Your PujaConnect verification code is <strong>${otp}</strong>.</p><p>It expires in 5 minutes.</p>`,
    config,
    transportFactory
  });
}

export async function requestRegistrationEmailOtp(userId, email, {
  sendEmail = sendGmailRegistrationOtp,
  config = env
} = {}) {
  const normalizedEmail = normalizeEmail(email);
  if (!isEmailConfigured(config)) {
    console.warn("Registration OTP email skipped:", {
      provider: config.EMAIL_PROVIDER || "disabled",
      status: "skipped",
      reason: config.EMAIL_PROVIDER === "gmail" ? "configuration_incomplete" : "provider_disabled"
    });
    throw makeDeliveryError("EMAIL_PROVIDER_DISABLED");
  }
  const account = await User.findOne({ _id: userId, email: normalizedEmail, emailVerified: false }).select("_id");
  if (!account) {
    const error = new Error("Unverified account was not found");
    error.statusCode = 404;
    throw error;
  }
  if (await User.exists({ email: normalizedEmail, _id: { $ne: userId } })) {
    const error = new Error("An account with this email already exists");
    error.statusCode = 409;
    throw error;
  }
  if (await EmailVerification.exists({ email: normalizedEmail, userId: { $ne: userId } })) {
    const error = new Error("This email address is pending verification by another account");
    error.statusCode = 409;
    throw error;
  }

  const now = new Date();
  const existing = await EmailVerification.findOne({ userId });
  if (existing?.resendAfter > now) {
    const error = new Error("Please wait before requesting another OTP");
    error.statusCode = 429;
    throw error;
  }
  const windowIsActive = existing?.windowStartedAt > new Date(now.getTime() - 15 * 60 * 1000);
  if (windowIsActive && existing.sendCount >= 5) {
    const error = new Error("Too many OTP requests. Try again later.");
    error.statusCode = 429;
    throw error;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const verification = await EmailVerification.findOneAndUpdate(
    { userId },
    {
      $set: {
        email: normalizedEmail,
        purpose: "REGISTRATION",
        method: "OTP",
        tokenHash: hashRegistrationOtp(otp),
        expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        resendAfter: new Date(now.getTime() + 60 * 1000),
        windowStartedAt: windowIsActive ? existing.windowStartedAt : now,
        sendCount: windowIsActive ? existing.sendCount + 1 : 1,
        attemptsRemaining: 5,
        purgeAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
      }
    },
    { upsert: true, returnDocument: "after" }
  );

  try {
    const delivery = await sendEmail({ to: normalizedEmail, otp, config });
    const acceptedCount = Array.isArray(delivery?.accepted) ? delivery.accepted.length : 0;
    const rejectedCount = Array.isArray(delivery?.rejected) ? delivery.rejected.length : 0;
    if (acceptedCount === 0 || rejectedCount > 0) {
      const code = rejectedCount > 0 ? "SMTP_RECIPIENT_REJECTED" : "SMTP_ACCEPTANCE_UNCONFIRMED";
      console.error("Registration OTP email was not accepted by SMTP:", {
        provider: "gmail",
        status: rejectedCount > 0 ? "rejected" : "unconfirmed",
        code
      });
      throw Object.assign(new Error("SMTP acceptance was not confirmed"), {
        statusCode: 503,
        code: "EMAIL_DELIVERY_FAILED"
      });
    }
    console.info("Registration OTP email accepted by SMTP:", { provider: "gmail", status: "accepted" });
  } catch (error) {
    if (error?.code !== "EMAIL_DELIVERY_FAILED") {
      console.error("Registration OTP email delivery failed:", {
        provider: "gmail",
        status: "failed",
        code: safeSmtpCode(error)
      });
    }
    throw makeDeliveryError("EMAIL_DELIVERY_FAILED");
  }

  return {
    email: verification.email,
    expiresInSeconds: 300,
    resendAfterSeconds: 60
  };
}

export async function consumeRegistrationEmailOtp(email, otp) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedOtp = String(otp || "");
  if (!/^\d{6}$/.test(normalizedOtp)) {
    const error = new Error("Enter a valid 6-digit verification code");
    error.statusCode = 400;
    throw error;
  }

  const verification = await EmailVerification.findOne({
    email: normalizedEmail,
    purpose: "REGISTRATION",
    method: "OTP"
  }).select("+tokenHash");
  if (!verification) {
    const error = new Error("Verification code is invalid or expired");
    error.statusCode = 400;
    throw error;
  }
  const now = new Date();
  if (verification.expiresAt <= now) {
    await EmailVerification.deleteOne({ _id: verification._id });
    const error = new Error("Verification code has expired");
    error.statusCode = 400;
    throw error;
  }
  if (verification.attemptsRemaining <= 0) {
    const error = new Error("Maximum verification attempts exceeded");
    error.statusCode = 429;
    throw error;
  }

  const candidateHash = Buffer.from(hashRegistrationOtp(normalizedOtp), "hex");
  const storedHash = Buffer.from(verification.tokenHash, "hex");
  if (candidateHash.length !== storedHash.length || !crypto.timingSafeEqual(candidateHash, storedHash)) {
    const updated = await EmailVerification.findOneAndUpdate(
      { _id: verification._id, attemptsRemaining: { $gt: 0 }, expiresAt: { $gt: now } },
      { $inc: { attemptsRemaining: -1 } },
      { returnDocument: "after" }
    );
    if (!updated || updated.attemptsRemaining <= 0) {
      const error = new Error("Maximum verification attempts exceeded");
      error.statusCode = 429;
      throw error;
    }
    const error = new Error("Verification code is incorrect");
    error.statusCode = 400;
    throw error;
  }

  const consumed = await EmailVerification.findOneAndDelete({
    _id: verification._id,
    tokenHash: verification.tokenHash,
    expiresAt: { $gt: now },
    attemptsRemaining: { $gt: 0 }
  });
  if (!consumed) {
    const error = new Error("Verification code is invalid, expired, or already used");
    error.statusCode = 400;
    throw error;
  }
  return { userId: consumed.userId, email: consumed.email };
}

export async function requestEmailVerification(userId, email, { sendEmail = sendGmailVerificationEmail, config = env } = {}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;
  if (await User.exists({ email: normalizedEmail, _id: { $ne: userId } })) {
    const error = new Error("This email address is already used by another account");
    error.statusCode = 409;
    throw error;
  }
  if (await EmailVerification.exists({ email: normalizedEmail, userId: { $ne: userId } })) {
    const error = new Error("This email address is pending verification by another account");
    error.statusCode = 409;
    throw error;
  }
  const now = new Date();
  let verification = await EmailVerification.findOne({ userId });
  if (verification?.resendAfter > now) {
    const error = new Error("Please wait before requesting another verification email");
    error.statusCode = 429;
    throw error;
  }
  if (verification?.sendCount >= 5 && verification.windowStartedAt > new Date(now.getTime() - 15 * 60 * 1000)) {
    const error = new Error("Too many email verification requests. Try again later.");
    error.statusCode = 429;
    throw error;
  }
  const token = crypto.randomBytes(32).toString("hex");
  verification = await EmailVerification.findOneAndUpdate(
    { userId },
    {
      $set: {
        email: normalizedEmail,
        purpose: "EMAIL_CHANGE",
        method: "LINK",
        tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
        resendAfter: new Date(now.getTime() + 60 * 1000),
        sendCount: verification && verification.windowStartedAt > new Date(now.getTime() - 15 * 60 * 1000)
          ? verification.sendCount + 1
          : 1,
        windowStartedAt: verification && verification.windowStartedAt > new Date(now.getTime() - 15 * 60 * 1000)
          ? verification.windowStartedAt
          : now,
        purgeAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
      }
    },
    { upsert: true, returnDocument: "after" }
  );
  const user = await User.findById(userId);
  if (user) {
    user.email = normalizedEmail;
    user.emailVerified = false;
    await user.save();
  }
  if (isEmailConfigured(config)) {
    const verificationUrl = new URL(`/verify-email?token=${encodeURIComponent(token)}`, config.PUBLIC_WEBSITE_URL).toString();
    try {
      const delivery = await sendEmail({ to: normalizedEmail, verificationUrl });
      const acceptedCount = Array.isArray(delivery?.accepted) ? delivery.accepted.length : 0;
      const rejectedCount = Array.isArray(delivery?.rejected) ? delivery.rejected.length : 0;
      if (acceptedCount > 0 && rejectedCount === 0) {
        console.info("Email verification accepted by SMTP:", { provider: "gmail", status: "accepted" });
      } else {
        console.error("Email verification SMTP acceptance was not confirmed:", {
          provider: "gmail",
          status: rejectedCount > 0 ? "rejected" : "unconfirmed",
          code: rejectedCount > 0 ? "SMTP_RECIPIENT_REJECTED" : "SMTP_ACCEPTANCE_UNCONFIRMED"
        });
      }
    } catch (error) {
      const code = typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
        ? error.code
        : "SMTP_ERROR";
      console.error("Email verification delivery failed:", { provider: "gmail", status: "failed", code });
    }
  } else {
    console.warn("Email verification delivery skipped:", {
      provider: config.EMAIL_PROVIDER || "disabled",
      status: "skipped",
      reason: config.EMAIL_PROVIDER === "gmail" ? "configuration_incomplete" : "provider_disabled"
    });
  }
  return config.NODE_ENV !== "production" ? token : null;
}

export async function verifyEmailToken(rawToken) {
  const tokenHash = crypto.createHash("sha256").update(String(rawToken)).digest("hex");
  const verification = await EmailVerification.findOne({
    tokenHash,
    expiresAt: { $gt: new Date() }
  }).select("+tokenHash");
  if (!verification) {
    const error = new Error("Email verification link is invalid or expired");
    error.statusCode = 400;
    throw error;
  }
  if (verification.method === "OTP" || verification.purpose === "REGISTRATION") {
    const error = new Error("Email verification link is invalid or expired");
    error.statusCode = 400;
    throw error;
  }
  if (await User.exists({ email: verification.email, _id: { $ne: verification.userId } })) {
    const error = new Error("This email address is already used by another account");
    error.statusCode = 409;
    throw error;
  }
  await User.updateOne(
    { _id: verification.userId, email: verification.email },
    { $set: { emailVerified: true } }
  );
  await EmailVerification.deleteOne({ _id: verification._id });
  return verification.email;
}
