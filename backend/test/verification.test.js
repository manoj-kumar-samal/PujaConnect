import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";
process.env.OTP_HASH_SECRET = "test-otp-secret-that-is-at-least-32-characters";

const { EmailVerification } = await import("../src/models/EmailVerification.js");
const { User } = await import("../src/models/User.js");
const { Member } = await import("../src/models/Member.js");
const { Counter } = await import("../src/models/Counter.js");
const { AuditLog } = await import("../src/models/AuditLog.js");
const { hashPassword, validatePasswordStrength, verifyPassword } = await import("../src/utils/password.js");
const { authenticate, createToken } = await import("../src/middleware/auth.middleware.js");
const {
  login,
  registerPublicAccount,
  requestPasswordReset,
  resetPassword,
  resendRegistrationOtp,
  verifyRegistrationOtp
} = await import("../src/services/auth.service.js");
const {
  requestEmailVerification,
  requestRegistrationEmailOtp,
  verifyEmailToken
} = await import("../src/services/email.service.js");

const gmailApiConfig = {
  EMAIL_PROVIDER: "gmail-api",
  GOOGLE_OAUTH_CLIENT_ID: "test-client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret",
  GOOGLE_OAUTH_REFRESH_TOKEN: "test-refresh-token",
  EMAIL_FROM_ADDRESS: "sender@gmail.com",
  PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
  PASSWORD_RESET_EXPIRES_MINUTES: 30,
  NODE_ENV: "test"
};
let deliveredOtp;

async function sendRegistrationOtp(userId, email) {
  return requestRegistrationEmailOtp(userId, email, {
    config: gmailApiConfig,
    sendEmail: async ({ to, otp }) => {
      assert.equal(to, email);
      deliveredOtp = otp;
      return { accepted: [to], rejected: [] };
    }
  });
}

let mongod;

before(async () => {
  mongod = await MongoMemoryReplSet.create({
    binary: { version: "7.0.24" },
    replSet: { count: 1 },
    instance: { launchTimeout: 60_000 }
  });
  await mongoose.connect(mongod.getUri());
});

beforeEach(async () => {
  deliveredOtp = null;
  await mongoose.connection.db.dropDatabase();
  await Promise.all([
    EmailVerification.createIndexes(),
    Member.createIndexes(),
    Counter.createIndexes(),
    AuditLog.createIndexes()
  ]);
});

after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

test("registration creates an unverified account with email OTP and optional mobile", async () => {
  const result = await registerPublicAccount({
    fullName: "OTP Member",
    email: "  MEMBER@test.local ",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const user = await User.findOne({ email: "member@test.local" });
  const challenge = await EmailVerification.findOne({ userId: user._id }).select("+tokenHash");

  assert.equal(result.email, "member@test.local");
  assert.equal("otp" in result, false);
  assert.equal(user.role, "MEMBER");
  assert.equal(user.accountStatus, "PENDING_VERIFICATION");
  assert.equal(user.emailVerified, false);
  assert.equal(user.phone, null);
  assert.equal(challenge.purpose, "REGISTRATION");
  assert.equal(challenge.method, "OTP");
  assert.ok(challenge.expiresAt <= new Date(Date.now() + 5 * 60 * 1000));
  assert.notEqual(challenge.tokenHash, deliveredOtp);
  assert.equal(await Member.countDocuments({ linkedUserId: user._id }), 0);
});

test("registration accepts both email and a valid optional mobile number", async () => {
  await registerPublicAccount({
    fullName: "Phone Member",
    email: "phone-member@test.local",
    phone: "9876543210",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const user = await User.findOne({ email: "phone-member@test.local" });
  assert.equal(user.phone, "+919876543210");
  assert.equal(user.phoneVerified, false);
});

test("re-registering an unverified email reuses its live OTP without changing account data", async () => {
  let deliveryCount = 0;
  const sendOtp = async (userId, email) => {
    deliveryCount += 1;
    return sendRegistrationOtp(userId, email);
  };
  await registerPublicAccount({
    fullName: "Original Registration",
    email: "resume-registration@test.local",
    phone: "9876543210",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp: sendOtp });

  const originalUser = await User.findOne({ email: "resume-registration@test.local" }).select("+passwordHash");
  const originalChallenge = await EmailVerification.findOne({ userId: originalUser._id }).select("+tokenHash");
  const originalHash = originalChallenge.tokenHash;
  const originalSendCount = originalChallenge.sendCount;
  originalChallenge.resendAfter = new Date(0);
  await originalChallenge.save();

  const resumed = await registerPublicAccount({
    fullName: "Changed Name",
    email: " RESUME-REGISTRATION@test.local ",
    phone: "9876543211",
    password: "DifferentPassword2!"
  }, { sendRegistrationOtp: sendOtp });

  const unchangedUser = await User.findById(originalUser._id).select("+passwordHash");
  const unchangedChallenge = await EmailVerification.findById(originalChallenge._id).select("+tokenHash");
  assert.equal(deliveryCount, 1);
  assert.equal(resumed.verificationPending, true);
  assert.equal(resumed.codeSent, false);
  assert.equal(resumed.otpExpired, false);
  assert.equal(resumed.resendAfterSeconds, 0);
  assert.equal(unchangedUser.fullName, "Original Registration");
  assert.equal(unchangedUser.phone, "+919876543210");
  assert.equal(unchangedUser.passwordHash, originalUser.passwordHash);
  assert.equal(unchangedChallenge.tokenHash, originalHash);
  assert.equal(unchangedChallenge.sendCount, originalSendCount);
  assert.equal(await User.countDocuments({ email: "resume-registration@test.local" }), 1);
  assert.equal(await Member.countDocuments({ linkedUserId: originalUser._id }), 0);
});

test("expired pending registration waits for cooldown, then issues and accepts a new OTP", async () => {
  let deliveryCount = 0;
  const sendOtp = async (userId, email) => {
    deliveryCount += 1;
    return sendRegistrationOtp(userId, email);
  };
  await registerPublicAccount({
    fullName: "Expired Registration",
    email: "expired-resume@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp: sendOtp });
  const oldOtp = deliveredOtp;
  let challenge = await EmailVerification.findOne({ email: "expired-resume@test.local" });
  challenge.expiresAt = new Date(0);
  challenge.resendAfter = new Date(Date.now() + 30_000);
  await challenge.save();

  const waiting = await registerPublicAccount({
    fullName: "Ignored Replacement Name",
    email: "expired-resume@test.local",
    phone: "",
    password: "DifferentPassword2!"
  }, { sendRegistrationOtp: sendOtp });
  assert.equal(waiting.verificationPending, true);
  assert.equal(waiting.otpExpired, true);
  assert.equal(waiting.codeSent, false);
  assert.ok(waiting.resendAfterSeconds > 0);
  assert.equal(deliveryCount, 1);

  challenge = await EmailVerification.findOne({ email: "expired-resume@test.local" });
  challenge.resendAfter = new Date(0);
  await challenge.save();
  const resent = await registerPublicAccount({
    fullName: "Still Ignored",
    email: "expired-resume@test.local",
    phone: "",
    password: "DifferentPassword2!"
  }, { sendRegistrationOtp: sendOtp });
  const newOtp = deliveredOtp;

  assert.equal(deliveryCount, 2);
  assert.equal(resent.verificationPending, true);
  assert.equal(resent.codeSent, true);
  assert.notEqual(newOtp, oldOtp);
  await assert.rejects(
    verifyRegistrationOtp({ email: "expired-resume@test.local", otp: oldOtp }),
    /incorrect/
  );
  const verified = await verifyRegistrationOtp({ email: "expired-resume@test.local", otp: newOtp });
  assert.equal(verified.user.fullName, "Expired Registration");
  assert.equal(verified.user.accountStatus, "ACTIVE");
  assert.equal(await Member.countDocuments({ linkedUserId: verified.user._id }), 1);
});

test("email verification links attach registration to an existing committee record without deleting it", async () => {
  const creator = await User.create({
    fullName: "Historical Record Creator",
    email: "historical-creator@test.local",
    passwordHash: "unused",
    role: "ADMIN",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const historicalMember = await Member.create({
    fullName: "Historical Committee Member",
    membershipNumber: "BC-2027-9901",
    email: "history@test.local",
    phone: "+919876543210",
    address: "Historical address",
    status: "ACTIVE",
    createdBy: creator._id,
    updatedBy: creator._id
  });
  await registerPublicAccount({
    fullName: "New Account Name",
    email: "history@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const verificationCode = deliveredOtp;
  const result = await verifyRegistrationOtp({ email: "history@test.local", otp: verificationCode });
  const preservedMember = await Member.findById(historicalMember._id);

  assert.equal(preservedMember.membershipNumber, "BC-2027-9901");
  assert.equal(preservedMember.fullName, "Historical Committee Member");
  assert.equal(preservedMember.linkedUserId.toString(), result.user._id.toString());
  assert.equal(await Member.countDocuments({ email: "history@test.local" }), 1);
});

test("membership number generation skips values already used by existing members", async () => {
  const creator = await User.create({
    fullName: "Membership Number Creator",
    email: "membership-number-creator@test.local",
    passwordHash: "unused",
    role: "ADMIN",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const year = new Date().getUTCFullYear();
  await Member.create({
    fullName: "Existing Number Member",
    membershipNumber: `BC-${year}-0001`,
    email: "existing-number-member@test.local",
    address: "Existing address",
    status: "ACTIVE",
    createdBy: creator._id,
    updatedBy: creator._id
  });

  await registerPublicAccount({
    fullName: "New Number Member",
    email: "new-number-member@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const result = await verifyRegistrationOtp({
    email: "new-number-member@test.local",
    otp: deliveredOtp
  });
  const createdMember = await Member.findOne({ linkedUserId: result.user._id });

  assert.equal(createdMember.membershipNumber, `BC-${year}-0002`);
  assert.equal(await Member.countDocuments({ membershipNumber: `BC-${year}-0001` }), 1);
});

test("registration requires a valid email and rejects duplicate normalized addresses", async () => {
  await assert.rejects(
    registerPublicAccount({ fullName: "Missing Email", email: "", phone: "", password: "StrongPassword1!" }, { sendRegistrationOtp }),
    /valid email/
  );
  await registerPublicAccount({
    fullName: "First Member",
    email: "DUPLICATE@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  await verifyRegistrationOtp({ email: "duplicate@test.local", otp: deliveredOtp });
  await assert.rejects(
    registerPublicAccount({
      fullName: "Second Member",
      email: "duplicate@test.local",
      phone: "",
      password: "StrongPassword1!"
    }, { sendRegistrationOtp }),
    /already exists/
  );
  assert.equal(await User.countDocuments({ email: "duplicate@test.local" }), 1);
});

test("registration OTP rejects wrong codes, limits attempts and prevents reuse", async () => {
  await registerPublicAccount({
    fullName: "Attempt Member",
    email: "attempts@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    await assert.rejects(
      verifyRegistrationOtp({ email: "attempts@test.local", otp: "000000" }),
      /incorrect/
    );
  }
  await assert.rejects(
    verifyRegistrationOtp({ email: "attempts@test.local", otp: "000000" }),
    /Maximum verification attempts/
  );
  await assert.rejects(
    verifyRegistrationOtp({ email: "attempts@test.local", otp: deliveredOtp }),
    /Maximum verification attempts/
  );
});

test("registration OTP expires and can be consumed only once", async () => {
  await registerPublicAccount({
    fullName: "Expiry Member",
    email: "expired@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const expired = await EmailVerification.findOne({ email: "expired@test.local" });
  expired.expiresAt = new Date(0);
  await expired.save();
  await assert.rejects(
    verifyRegistrationOtp({ email: "expired@test.local", otp: deliveredOtp }),
    /expired/
  );

  await registerPublicAccount({
    fullName: "Single Use Member",
    email: "single-use@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const code = deliveredOtp;
  const result = await verifyRegistrationOtp({ email: "single-use@test.local", otp: code });
  assert.equal(result.user.emailVerified, true);
  assert.equal(result.user.accountStatus, "ACTIVE");
  assert.equal(result.isNewRegistration, true);
  await assert.rejects(
    verifyRegistrationOtp({ email: "single-use@test.local", otp: code }),
    /invalid or expired/
  );
  assert.equal(await Member.countDocuments({ linkedUserId: result.user._id }), 1);
});

test("registration resend cooldown invalidates the previous code and caps sends", async () => {
  await registerPublicAccount({
    fullName: "Resend Member",
    email: "resend@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  const previousCode = deliveredOtp;
  await assert.rejects(
    resendRegistrationOtp({ email: "resend@test.local" }, { sendRegistrationOtp }),
    /wait/
  );
  let challenge = await EmailVerification.findOne({ email: "resend@test.local" });
  challenge.resendAfter = new Date(0);
  await challenge.save();
  await resendRegistrationOtp({ email: "resend@test.local" }, { sendRegistrationOtp });
  const currentCode = deliveredOtp;
  assert.notEqual(currentCode, previousCode);
  await assert.rejects(
    verifyRegistrationOtp({ email: "resend@test.local", otp: previousCode }),
    /incorrect/
  );
  assert.equal((await EmailVerification.findOne({ email: "resend@test.local" })).sendCount, 2);

  for (let send = 0; send < 3; send += 1) {
    challenge = await EmailVerification.findOne({ email: "resend@test.local" });
    challenge.resendAfter = new Date(0);
    await challenge.save();
    await resendRegistrationOtp({ email: "resend@test.local" }, { sendRegistrationOtp });
  }
  challenge = await EmailVerification.findOne({ email: "resend@test.local" });
  challenge.resendAfter = new Date(0);
  await challenge.save();
  await assert.rejects(
    resendRegistrationOtp({ email: "resend@test.local" }, { sendRegistrationOtp }),
    /Too many OTP requests/
  );
});

test("unverified accounts cannot log in; verified accounts can", async () => {
  await registerPublicAccount({
    fullName: "Login Member",
    email: "login@test.local",
    phone: "",
    password: "StrongPassword1!"
  }, { sendRegistrationOtp });
  await assert.rejects(
    login({ email: "login@test.local", password: "StrongPassword1!" }),
    (error) => error.code === "EMAIL_NOT_VERIFIED"
  );
  const code = deliveredOtp;
  await verifyRegistrationOtp({ email: "login@test.local", otp: code });
  const user = await login({ email: "login@test.local", password: "StrongPassword1!" });
  assert.equal(user.emailVerified, true);
  assert.equal(user.accountStatus, "ACTIVE");
});

test("password reset remains available after email verification enforcement", async () => {
  const user = await User.create({
    fullName: "Password Reset Member",
    email: "password-reset@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const sentEmails = [];
  const resetRequest = await requestPasswordReset(user.email, {
    config: gmailApiConfig,
    sendEmail: async (email) => {
      sentEmails.push(email);
      return { accepted: [email.to], rejected: [] };
    }
  });
  const resetToken = resetRequest.developmentResetToken;
  assert.ok(resetToken);
  assert.equal(resetRequest.emailSent, true);
  assert.equal(resetRequest.maskedEmail, "p****t@test.local");
  assert.equal(resetRequest.email, undefined);
  assert.equal(resetRequest.resetUrl, undefined);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, user.email);
  const sentUrl = new URL(sentEmails[0].resetUrl);
  assert.equal(sentUrl.origin, "https://pujaconnect.example");
  assert.equal(sentUrl.pathname, "/reset-password");
  assert.equal(sentUrl.searchParams.get("token"), resetToken);

  const pendingReset = await User.findById(user._id).select("+passwordResetTokenHash +passwordResetExpiresAt");
  assert.equal(pendingReset.passwordResetTokenHash, crypto.createHash("sha256").update(resetToken).digest("hex"));
  assert.notEqual(pendingReset.passwordResetTokenHash, resetToken);
  assert.ok(pendingReset.passwordResetExpiresAt > new Date(Date.now() + 29 * 60 * 1000));
  const unknownReset = await requestPasswordReset("unknown-password-reset@test.local", {
    config: gmailApiConfig,
    sendEmail: async (email) => sentEmails.push(email)
  });
  assert.equal(unknownReset.emailSent, false);
  assert.equal(unknownReset.maskedEmail, null);
  assert.equal(sentEmails.length, 1);

  const oldSession = createToken(user);
  const replacement = await requestPasswordReset(user.email, {
    config: gmailApiConfig,
    sendEmail: async (email) => {
      sentEmails.push(email);
      return { accepted: [email.to], rejected: [] };
    }
  });
  const replacementToken = replacement.developmentResetToken;
  assert.notEqual(replacementToken, resetToken);
  await assert.rejects(resetPassword(resetToken, "welcome1"), /invalid or expired/);

  const updatedUser = await resetPassword(replacementToken, "welcome1");
  assert.equal(updatedUser.tokenVersion, 1);
  const clearedReset = await User.findById(user._id).select("+passwordResetTokenHash +passwordResetExpiresAt");
  assert.equal(clearedReset.passwordResetTokenHash, null);
  assert.equal(clearedReset.passwordResetExpiresAt, null);
  const authResponse = {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  await authenticate(
    { headers: {}, cookies: { pujaconnect_auth: oldSession } },
    authResponse,
    () => assert.fail("A pre-reset session must not authenticate")
  );
  assert.equal(authResponse.statusCode, 401);
  await assert.rejects(resetPassword(replacementToken, "welcome1"), /invalid or expired/);
  assert.equal(await login({ email: user.email, password: "StrongPassword1!" }), null);
  assert.equal((await login({ email: user.email, password: "welcome1" }))._id.toString(), user._id.toString());
});

test("password policy accepts simple 8-character registration passwords", async () => {
  assert.equal(validatePasswordStrength("manoj123"), true);
  assert.equal(validatePasswordStrength("welcome1"), true);
  assert.equal(validatePasswordStrength(""), false);
  assert.equal(validatePasswordStrength("1234567"), false);
  assert.equal(validatePasswordStrength("a".repeat(129)), false);

  await registerPublicAccount({
    fullName: "Simple Password Member",
    email: "simple-password@test.local",
    phone: "",
    password: "manoj123"
  }, { sendRegistrationOtp: async () => ({ codeSent: true }) });
  const user = await User.findOne({ email: "simple-password@test.local" }).select("+passwordHash");
  assert.equal(await verifyPassword("manoj123", user.passwordHash), true);
});

test("expired password reset tokens cannot update the password", async () => {
  const user = await User.create({
    fullName: "Expired Reset Member",
    email: "expired-password-reset@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const { developmentResetToken: token } = await requestPasswordReset(user.email);
  await User.updateOne({ _id: user._id }, { $set: { passwordResetExpiresAt: new Date(0) } });
  await assert.rejects(resetPassword(token, "NewStrongPassword2!"), /invalid or expired/);
  assert.equal(await login({ email: user.email, password: "StrongPassword1!" }) !== null, true);
});

test("password reset delivery failures log only safe error metadata", async () => {
  const user = await User.create({
    fullName: "Reset Delivery Failure",
    email: "reset-delivery-failure@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  let resetUrl;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (entry) => loggedErrors.push(String(entry));

  try {
    await assert.rejects(
      requestPasswordReset(user.email, {
        config: gmailApiConfig,
        sendEmail: async (message) => {
          resetUrl = message.resetUrl;
          throw Object.assign(new Error(`Sensitive message ${message.to} ${message.resetUrl}`), {
            code: new URL(message.resetUrl).searchParams.get("token")
          });
        }
      }),
      (error) => error.code === "PASSWORD_RESET_DELIVERY_FAILED"
    );
  } finally {
    console.error = originalConsoleError;
  }

  const diagnostic = JSON.parse(loggedErrors[0]);
  assert.equal(diagnostic.stage, "password_reset.email_delivery");
  assert.equal(diagnostic.errorClass, "Error");
  assert.equal(diagnostic.errorCode, "GOOGLE_API_ERROR");
  assert.equal(JSON.stringify(diagnostic).includes(user.email), false);
  assert.equal(JSON.stringify(diagnostic).includes(new URL(resetUrl).searchParams.get("token")), false);
  assert.equal(JSON.stringify(diagnostic).includes("Sensitive message"), false);
});

test("a password reset token can only be consumed once under concurrent submissions", async () => {
  const user = await User.create({
    fullName: "Concurrent Reset Member",
    email: "concurrent-password-reset@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const { developmentResetToken: token } = await requestPasswordReset(user.email);
  const results = await Promise.allSettled([
    resetPassword(token, "NewStrongPassword2!"),
    resetPassword(token, "AnotherStrongPassword3!")
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  const updatedUser = await User.findById(user._id);
  assert.equal(updatedUser.tokenVersion, 1);
  assert.equal(
    await login({ email: user.email, password: "NewStrongPassword2!" }) !== null ||
    await login({ email: user.email, password: "AnotherStrongPassword3!" }) !== null,
    true
  );
});

test("email verification requires verification and blocks duplicate verified emails", async () => {
  const first = await User.create({
    fullName: "Email Member",
    email: "member@test.local",
    phone: "+919876543212",
    phoneVerified: true,
    role: "MEMBER",
    passwordHash: "unused"
  });
  assert.equal(first.emailVerified, false);
  const token = await requestEmailVerification(first._id, "member@test.local");
  assert.ok(token);
  const pending = await EmailVerification.findOne({ userId: first._id });
  assert.ok(pending.expiresAt > new Date());

  assert.equal(await verifyEmailToken(token), "member@test.local");
  assert.equal((await User.findById(first._id)).emailVerified, true);

  const second = await User.create({
    fullName: "Duplicate Email",
    phone: "+919876543213",
    phoneVerified: true,
    role: "MEMBER",
    passwordHash: "unused"
  });
  await assert.rejects(
    requestEmailVerification(second._id, "member@test.local"),
    /already used/
  );
});
