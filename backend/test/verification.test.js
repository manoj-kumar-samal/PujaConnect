import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import crypto from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";
process.env.SMS_PROVIDER = "msg91";
process.env.MSG91_AUTH_KEY = "test-auth-key";
process.env.MSG91_NOTIFICATION_FLOW_ID = "test-notification-flow";
process.env.MSG91_OTP_FLOW_ID = "test-otp-flow";
process.env.OTP_HASH_SECRET = "test-otp-secret-that-is-at-least-32-characters";
globalThis.fetch = async () => ({ ok: true, json: async () => ({ request_id: "otp-test-request" }) });

const { RegistrationChallenge } = await import("../src/models/RegistrationChallenge.js");
const { EmailVerification } = await import("../src/models/EmailVerification.js");
const { User } = await import("../src/models/User.js");
const { registerPublicAccount, resendRegistrationOtp, verifyRegistrationOtp } = await import("../src/services/auth.service.js");
const { requestEmailVerification, verifyEmailToken } = await import("../src/services/email.service.js");

let mongod;

before(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await mongoose.connect(mongod.getUri());
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

test("mobile OTP registration enforces expiry, resend cooldown and attempt limits", async () => {
  await registerPublicAccount({
    fullName: "OTP Member",
    email: null,
    phone: "9876543210",
    password: "StrongPassword1!"
  });
  const challenge = await RegistrationChallenge.findOne({ phone: "+919876543210" }).select("+otpHash");
  assert.ok(challenge.expiresAt <= new Date(Date.now() + 5 * 60 * 1000));

  await assert.rejects(
    resendRegistrationOtp({ phone: "9876543210" }),
    /wait/
  );
  challenge.resendAfter = new Date(0);
  challenge.attemptsRemaining = 1;
  challenge.otpHash = crypto.createHmac("sha256", process.env.OTP_HASH_SECRET).update("123456").digest("hex");
  await challenge.save();

  await assert.rejects(
    verifyRegistrationOtp({ phone: "9876543210", otp: "000000" }),
    /0 attempts remaining/
  );
  await assert.rejects(
    verifyRegistrationOtp({ phone: "9876543210", otp: "123456" }),
    /Maximum OTP attempts/
  );

  await RegistrationChallenge.deleteMany({});
  await registerPublicAccount({
    fullName: "Expiry Member",
    email: null,
    phone: "9876543211",
    password: "StrongPassword1!"
  });
  const expired = await RegistrationChallenge.findOne({ phone: "+919876543211" });
  expired.expiresAt = new Date(0);
  await expired.save();
  await assert.rejects(
    verifyRegistrationOtp({ phone: "9876543211", otp: "123456" }),
    /expired/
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
    /already verified/
  );
});
