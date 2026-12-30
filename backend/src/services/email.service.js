import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env.js";
import { EmailVerification } from "../models/EmailVerification.js";
import { withVerificationStage } from "../utils/verificationDiagnostics.js";
import { User } from "../models/User.js";

const GMAIL_API_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const MAX_EMAIL_ATTACHMENTS = 5;
const MAX_EMAIL_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashRegistrationOtp(otp) {
  const secret = env.OTP_HASH_SECRET || "development-only-otp-secret-change-before-production";
  return crypto.createHmac("sha256", secret).update(String(otp)).digest("hex");
}

function safeEmailProviderCode(error) {
  const status = Number(error?.response?.status || error?.status);
  if (Number.isInteger(status) && status >= 100 && status <= 599) {
    return `GMAIL_API_HTTP_${status}`;
  }
  const code = typeof error?.code === "string"
    ? error.code
    : typeof error?.cause?.code === "string"
      ? error.cause.code
      : "";
  const normalizedCode = code.toUpperCase();
  return /^[A-Z0-9_]+$/.test(normalizedCode) ? normalizedCode : "GOOGLE_API_ERROR";
}

function makeDeliveryError(code) {
  const error = new Error("Verification email could not be sent. Please try again.");
  error.statusCode = 503;
  error.code = code;
  return error;
}

export function isEmailConfigured(config = env) {
  return config.EMAIL_PROVIDER === "gmail-api" &&
    Boolean(config.GOOGLE_OAUTH_CLIENT_ID) &&
    Boolean(config.GOOGLE_OAUTH_CLIENT_SECRET) &&
    Boolean(config.GOOGLE_OAUTH_REFRESH_TOKEN) &&
    Boolean(config.EMAIL_FROM_ADDRESS);
}

function emailHeaderAddress(address) {
  const value = String(address || "").trim();
  if (/[\r\n]/.test(value) || !/^[^\s<>@]+@[^\s<>@]+$/.test(value)) {
    const error = new Error("Invalid email message address");
    error.statusCode = 400;
    error.code = "EMAIL_ADDRESS_INVALID";
    throw error;
  }
  return value;
}

function base64Lines(value) {
  const encoded = Buffer.from(String(value), "utf8").toString("base64");
  return encoded.match(/.{1,76}/g)?.join("\r\n") || "";
}

function validateEmailAttachments(attachments) {
  if (!Array.isArray(attachments) || attachments.length > MAX_EMAIL_ATTACHMENTS) {
    const error = new Error("Invalid email attachments");
    error.statusCode = 400;
    error.code = "EMAIL_ATTACHMENTS_INVALID";
    throw error;
  }
  let totalBytes = 0;
  const validated = attachments.map((attachment) => {
    const validContent = Buffer.isBuffer(attachment?.content) ||
      attachment?.content instanceof Uint8Array ||
      typeof attachment?.content === "string";
    if (
      !attachment ||
      typeof attachment.filename !== "string" ||
      !attachment.filename.trim() ||
      attachment.filename.length > 255 ||
      !/^[\w.+-]+\/[\w.+-]+$/.test(attachment.contentType || "") ||
      !validContent
    ) {
      const error = new Error("Invalid email attachment");
      error.statusCode = 400;
      error.code = "EMAIL_ATTACHMENT_INVALID";
      throw error;
    }
    const contentSize = typeof attachment.content === "string"
      ? Buffer.byteLength(attachment.content)
      : attachment.content.byteLength;
    if (contentSize === 0) {
      const error = new Error("Email attachment is empty");
      error.statusCode = 400;
      error.code = "EMAIL_ATTACHMENT_INVALID";
      throw error;
    }
    totalBytes += contentSize;
    if (totalBytes > MAX_EMAIL_ATTACHMENT_BYTES) {
      const error = new Error("Email attachments exceed the size limit");
      error.statusCode = 413;
      error.code = "EMAIL_ATTACHMENTS_TOO_LARGE";
      throw error;
    }
    const content = Buffer.isBuffer(attachment.content)
      ? attachment.content
      : Buffer.from(attachment.content);
    return { ...attachment, content };
  });
  return validated;
}

function createRawMessage({ from, to, subject, text, html, attachments = [] }) {
  if (/[\r\n]/.test(subject)) {
    const error = new Error("Invalid email message subject");
    error.statusCode = 400;
    error.code = "EMAIL_SUBJECT_INVALID";
    throw error;
  }
  const sender = emailHeaderAddress(from);
  const recipient = emailHeaderAddress(to);
  const encodedSubject = /^[\x20-\x7e]*$/.test(subject)
    ? subject
    : `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const boundary = `PujaConnect_${crypto.randomBytes(18).toString("hex")}`;
  const alternative = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(html),
    `--${boundary}--`
  ].join("\r\n");
  const mimeMessage = attachments.length
    ? [
      `From: ${sender}`,
      `To: ${recipient}`,
      `Subject: ${encodedSubject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      'Content-Type: multipart/alternative; boundary="PujaConnectAlternative"',
      "",
      alternative.replaceAll(boundary, "PujaConnectAlternative"),
      ...attachments.flatMap((attachment) => {
        const filename = String(attachment.filename || "attachment")
          .replace(/[\r\n"\\]/g, "_")
          .slice(0, 120);
        const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(attachment.contentType || "")
          ? attachment.contentType
          : "application/octet-stream";
        const encoded = Buffer.from(attachment.content).toString("base64").match(/.{1,76}/g)?.join("\r\n") || "";
        return [
          `--${boundary}`,
          `Content-Type: ${contentType}; name="${filename}"`,
          "Content-Transfer-Encoding: base64",
          `Content-Disposition: attachment; filename="${filename}"`,
          "",
          encoded
        ];
      }),
      `--${boundary}--`,
      ""
    ].join("\r\n")
    : [
      `From: ${sender}`,
      `To: ${recipient}`,
      `Subject: ${encodedSubject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      alternative,
      ""
    ].join("\r\n");
  return Buffer.from(mimeMessage, "utf8").toString("base64url");
}

export async function sendTransactionalEmail({
  to,
  subject,
  text,
  html,
  attachments = [],
  config = env,
  oauthClientFactory = (clientId, clientSecret) => new OAuth2Client(clientId, clientSecret),
  fetchImpl = globalThis.fetch
}) {
  attachments = validateEmailAttachments(attachments);
  if (!isEmailConfigured(config)) {
    const error = new Error("Gmail API is not configured");
    error.statusCode = 503;
    error.code = "EMAIL_PROVIDER_DISABLED";
    throw error;
  }
  const oauthClient = oauthClientFactory(
    config.GOOGLE_OAUTH_CLIENT_ID,
    config.GOOGLE_OAUTH_CLIENT_SECRET
  );
  oauthClient.setCredentials({ refresh_token: config.GOOGLE_OAUTH_REFRESH_TOKEN });
  const { token } = await oauthClient.getAccessToken();
  if (!token) {
    const error = new Error("Google OAuth did not provide an access token");
    error.code = "GOOGLE_ACCESS_TOKEN_MISSING";
    throw error;
  }

  const raw = createRawMessage({ from: config.EMAIL_FROM_ADDRESS, to, subject, text, html, attachments });
  const response = await fetchImpl(GMAIL_API_SEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ raw })
  });
  if (!response.ok) {
    const error = new Error("Gmail API rejected the email request");
    error.code = `GMAIL_API_HTTP_${response.status}`;
    error.status = response.status;
    throw error;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    const error = new Error("Gmail API returned an invalid response");
    error.code = "GMAIL_API_INVALID_RESPONSE";
    throw error;
  }
  if (typeof result?.id !== "string" || !result.id) {
    const error = new Error("Gmail API returned an invalid response");
    error.code = "GMAIL_API_INVALID_RESPONSE";
    throw error;
  }
  return { accepted: [to], rejected: [] };
}

export async function sendGmailVerificationEmail({
  to,
  verificationUrl,
  config = env,
  oauthClientFactory,
  fetchImpl
}) {
  return sendTransactionalEmail({
    to,
    subject: "Verify your PujaConnect email",
    text: `Verify your PujaConnect email using this link: ${verificationUrl}\n\nThis link expires in 30 minutes.`,
    html: `<p>Verify your PujaConnect email by <a href="${verificationUrl}">using this secure link</a>.</p><p>This link expires in 30 minutes.</p>`,
    config,
    oauthClientFactory,
    fetchImpl
  });
}

export async function sendGmailRegistrationOtp({
  to,
  otp,
  config = env,
  oauthClientFactory,
  fetchImpl
}) {
  return sendTransactionalEmail({
    to,
    subject: "Your PujaConnect verification code",
    text: `Your PujaConnect verification code is ${otp}. It expires in 5 minutes.`,
    html: `<p>Your PujaConnect verification code is <strong>${otp}</strong>.</p><p>It expires in 5 minutes.</p>`,
    config,
    oauthClientFactory,
    fetchImpl
  });
}

export async function sendGmailPasswordReset({
  to,
  resetUrl,
  config = env,
  oauthClientFactory,
  fetchImpl
}) {
  return sendTransactionalEmail({
    to,
    subject: "Reset your PujaConnect password",
    text: `Reset your PujaConnect password using this secure link: ${resetUrl}\n\nThis link expires in ${config.PASSWORD_RESET_EXPIRES_MINUTES || env.PASSWORD_RESET_EXPIRES_MINUTES} minutes. If you did not request a password reset, you can ignore this email.`,
    html: `<p>Reset your PujaConnect password using <a href="${resetUrl}">this secure link</a>.</p><p>This link expires in ${config.PASSWORD_RESET_EXPIRES_MINUTES || env.PASSWORD_RESET_EXPIRES_MINUTES} minutes. If you did not request a password reset, you can ignore this email.</p>`,
    config,
    oauthClientFactory,
    fetchImpl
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
      reason: config.EMAIL_PROVIDER === "gmail-api" ? "configuration_incomplete" : "provider_disabled"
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
      const code = rejectedCount > 0 ? "GMAIL_API_RECIPIENT_REJECTED" : "GMAIL_API_ACCEPTANCE_UNCONFIRMED";
      console.error("Registration OTP email was not accepted by Gmail API:", {
        provider: "gmail-api",
        status: rejectedCount > 0 ? "rejected" : "unconfirmed",
        code
      });
      throw Object.assign(new Error("Gmail API acceptance was not confirmed"), {
        statusCode: 503,
        code: "EMAIL_DELIVERY_FAILED"
      });
    }
    console.info("Registration OTP email accepted by Gmail API:", { provider: "gmail-api", status: "accepted" });
  } catch (error) {
    if (error?.code !== "EMAIL_DELIVERY_FAILED") {
      console.error("Registration OTP email delivery failed:", {
        provider: "gmail-api",
        status: "failed",
        code: safeEmailProviderCode(error)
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

export async function getRegistrationEmailOtpStatus(userId, email) {
  const now = new Date();
  const verification = await EmailVerification.findOne({
    userId,
    email: normalizeEmail(email),
    purpose: "REGISTRATION",
    method: "OTP"
  }).select("expiresAt resendAfter attemptsRemaining windowStartedAt sendCount");
  if (!verification) {
    return {
      hasChallenge: false,
      canVerify: false,
      otpExpired: false,
      attemptsExhausted: false,
      expiresInSeconds: 0,
      resendAfterSeconds: 0,
      sendLimitRemainingSeconds: 0
    };
  }

  const expiresInSeconds = Math.max(0, Math.ceil((verification.expiresAt.getTime() - now.getTime()) / 1000));
  const resendAfterSeconds = Math.max(0, Math.ceil((verification.resendAfter.getTime() - now.getTime()) / 1000));
  const sendLimitResetAt = new Date(verification.windowStartedAt.getTime() + 15 * 60 * 1000);
  const sendLimitRemainingSeconds = verification.sendCount >= 5 && sendLimitResetAt > now
    ? Math.ceil((sendLimitResetAt.getTime() - now.getTime()) / 1000)
    : 0;
  const otpExpired = expiresInSeconds === 0;
  const attemptsExhausted = verification.attemptsRemaining <= 0;
  return {
    hasChallenge: true,
    canVerify: !otpExpired && !attemptsExhausted,
    otpExpired,
    attemptsExhausted,
    expiresInSeconds,
    resendAfterSeconds,
    sendLimitRemainingSeconds
  };
}

export async function validateRegistrationEmailOtp(email, otp, { correlationId } = {}) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedOtp = String(otp || "");
  await withVerificationStage(correlationId, "otp.challenge.input_validate", async () => {
    if (/^\d{6}$/.test(normalizedOtp)) return;
    const error = new Error("Enter a valid 6-digit verification code");
    error.statusCode = 400;
    error.code = "OTP_FORMAT_INVALID";
    throw error;
  });

  const verification = await withVerificationStage(correlationId, "otp.challenge.lookup", () =>
    EmailVerification.findOne({
      email: normalizedEmail,
      purpose: "REGISTRATION",
      method: "OTP"
    }).select("+tokenHash")
  );
  await withVerificationStage(correlationId, "otp.challenge.validate", async () => {
    if (verification) return;
    const error = new Error("Verification code is invalid or expired");
    error.statusCode = 400;
    error.code = "OTP_CHALLENGE_MISSING";
    throw error;
  });
  const now = new Date();
  if (verification.expiresAt <= now) {
    await withVerificationStage(correlationId, "otp.challenge.expiration_cleanup", async () => {
      await EmailVerification.deleteOne({
        _id: verification._id,
        tokenHash: verification.tokenHash,
        expiresAt: verification.expiresAt
      });
      const error = new Error("Verification code has expired");
      error.statusCode = 400;
      error.code = "OTP_CHALLENGE_EXPIRED";
      throw error;
    });
  }
  await withVerificationStage(correlationId, "otp.challenge.attempts_validate", async () => {
    if (verification.attemptsRemaining > 0) return;
    const error = new Error("Maximum verification attempts exceeded");
    error.statusCode = 429;
    error.code = "OTP_ATTEMPTS_EXHAUSTED";
    throw error;
  });

  const matches = await withVerificationStage(correlationId, "otp.challenge.compare", async () => {
    const candidateHash = Buffer.from(hashRegistrationOtp(normalizedOtp), "hex");
    const storedHash = Buffer.from(verification.tokenHash, "hex");
    return candidateHash.length === storedHash.length && crypto.timingSafeEqual(candidateHash, storedHash);
  });
  if (!matches) {
    const updated = await withVerificationStage(correlationId, "otp.attempt.decrement", () =>
      EmailVerification.findOneAndUpdate(
        {
          _id: verification._id,
          tokenHash: verification.tokenHash,
          attemptsRemaining: { $gt: 0 },
          expiresAt: { $gt: now }
        },
        { $inc: { attemptsRemaining: -1 } },
        { returnDocument: "after" }
      )
    );
    await withVerificationStage(correlationId, "otp.attempt.result", async () => {
      if (!updated) {
        const error = new Error("Verification code is invalid, expired, or already used");
        error.statusCode = 400;
        error.code = "OTP_CHALLENGE_UNAVAILABLE";
        throw error;
      }
      if (updated.attemptsRemaining <= 0) {
        const error = new Error("Maximum verification attempts exceeded");
        error.statusCode = 429;
        error.code = "OTP_ATTEMPTS_EXHAUSTED";
        throw error;
      }
      const error = new Error("Verification code is incorrect");
      error.statusCode = 400;
      error.code = "OTP_INCORRECT";
      throw error;
    });
  }

  return verification;
}

export async function consumeRegistrationEmailOtp(verification, { correlationId, session } = {}) {
  const now = new Date();
  const consumed = await withVerificationStage(correlationId, "otp.challenge.consume", () =>
    EmailVerification.findOneAndDelete({
      _id: verification._id,
      tokenHash: verification.tokenHash,
      expiresAt: { $gt: now },
      attemptsRemaining: { $gt: 0 },
      purpose: "REGISTRATION",
      method: "OTP"
    }).session(session)
  );
  await withVerificationStage(correlationId, "otp.challenge.consume.validate", async () => {
    if (consumed) return;
    const error = new Error("Verification code is invalid, expired, or already used");
    error.statusCode = 400;
    error.code = "OTP_CHALLENGE_UNAVAILABLE";
    throw error;
  });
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
        console.info("Email verification accepted by Gmail API:", { provider: "gmail-api", status: "accepted" });
      } else {
        console.error("Email verification Gmail API acceptance was not confirmed:", {
          provider: "gmail-api",
          status: rejectedCount > 0 ? "rejected" : "unconfirmed",
          code: rejectedCount > 0 ? "GMAIL_API_RECIPIENT_REJECTED" : "GMAIL_API_ACCEPTANCE_UNCONFIRMED"
        });
      }
    } catch (error) {
      console.error("Email verification delivery failed:", {
        provider: "gmail-api",
        status: "failed",
        code: safeEmailProviderCode(error)
      });
    }
  } else {
    console.warn("Email verification delivery skipped:", {
      provider: config.EMAIL_PROVIDER || "disabled",
      status: "skipped",
      reason: config.EMAIL_PROVIDER === "gmail-api" ? "configuration_incomplete" : "provider_disabled"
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
