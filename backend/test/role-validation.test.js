import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { OAuth2Client } from "google-auth-library";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import supertest from "supertest";
import fs from "node:fs/promises";
import path from "node:path";

process.env.NODE_ENV = "test";
process.env.EMAIL_PROVIDER = "disabled";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";
process.env.OTP_HASH_SECRET = "test-otp-secret-that-is-at-least-32-characters";

let mongod;
let request;
let deliveredRegistrationOtp;
const uploadedPaths = [];

function auth(token) {
  return {
    Authorization: `Bearer ${token}`,
    Cookie: "pujaconnect_csrf=test-token",
    "X-CSRF-Token": "test-token"
  };
}

const { User } = await import("../src/models/User.js");
const { Member } = await import("../src/models/Member.js");
const { Notification } = await import("../src/models/Notification.js");
const { EmailVerification } = await import("../src/models/EmailVerification.js");
const { AuditLog } = await import("../src/models/AuditLog.js");
const { Counter } = await import("../src/models/Counter.js");
const { registerPublicAccount, requestPasswordReset } = await import("../src/services/auth.service.js");
const { requestRegistrationEmailOtp } = await import("../src/services/email.service.js");
const { getDashboardSummary } = await import("../src/services/dashboard.service.js");
const { env } = await import("../src/config/env.js");
const { hashPassword, verifyPassword } = await import("../src/utils/password.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");
User.schema.path("emailVerified").default(true);

const gmailApiConfig = {
  EMAIL_PROVIDER: "gmail-api",
  GOOGLE_OAUTH_CLIENT_ID: "test-client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret",
  GOOGLE_OAUTH_REFRESH_TOKEN: "test-refresh-token",
  EMAIL_FROM_ADDRESS: "sender@gmail.com",
  PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
  NODE_ENV: "test"
};

async function registerWithTestEmail(input) {
  return registerPublicAccount(input, {
    sendRegistrationOtp: (userId, email) => requestRegistrationEmailOtp(userId, email, {
      config: gmailApiConfig,
      sendEmail: async ({ to, otp }) => {
        deliveredRegistrationOtp = otp;
        return { accepted: [to], rejected: [] };
      }
    })
  });
}

async function completeRegistration(request, email, otp = deliveredRegistrationOtp) {
  return request.post("/api/v1/auth/register/verify-otp").send({ email, otp });
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({
    binary: { version: "7.0.24" },
    replSet: { count: 1 },
    instance: { launchTimeout: 60_000 }
  });
  await mongoose.connect(mongod.getUri());
  const app = (await import("../src/server.js")).app;
  request = supertest(app);
});

beforeEach(async () => {
  deliveredRegistrationOtp = null;
  await mongoose.connection.db.dropDatabase();
  await Promise.all([
    EmailVerification.createIndexes(),
    Member.createIndexes(),
    Counter.createIndexes(),
    AuditLog.createIndexes()
  ]);
});

after(async () => {
  await Promise.all(uploadedPaths.map((filePath) => fs.unlink(filePath).catch(() => {})));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test("the four supported roles can authenticate", async () => {
  const password = "TestPassword1!";
  const passwordHash = await hashPassword(password);
  for (const role of ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"]) {
    await User.create({
      fullName: `${role} User`,
      email: `${role.toLowerCase()}@test.local`,
      passwordHash,
      role,
      accountStatus: "ACTIVE"
    });
    const response = await request.post("/api/v1/auth/login").send({
      email: `${role.toLowerCase()}@test.local`,
      password
    });
    assert.equal(response.status, 200);
    assert.equal(typeof response.body.data.token, "string");
    assert.equal(response.body.data.user.role, role);
    assert.ok(Array.isArray(response.body.data.user.permissions));
    assert.equal(response.body.data.user.permissions.includes("*"), role === "ADMIN");
    assert.ok(response.headers["set-cookie"].some((cookie) =>
      cookie.startsWith("pujaconnect_auth=") && cookie.includes("HttpOnly")
    ));
    const cookie = response.headers["set-cookie"]
      .find((value) => value.startsWith("pujaconnect_auth="))
      .split(";")[0];
    const profile = await request.get("/api/v1/auth/me").set("Cookie", cookie);
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.user.role, role);
  }
});

test("mobile Bearer and web cookie authentication preserve their CSRF behavior", async () => {
  const user = await User.create({
    fullName: "Dual Auth Member",
    email: "dual-auth@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "MEMBER",
    accountStatus: "ACTIVE"
  });
  const token = createToken(user);
  const cookieValue = `pujaconnect_auth=${token}`;

  const cookieMe = await request.get("/api/v1/auth/me").set("Cookie", cookieValue);
  assert.equal(cookieMe.status, 200);
  assert.equal(cookieMe.body.data.user.id, user._id.toString());
  assert.equal(cookieMe.body.data.token, undefined);

  const csrfMissing = await request.patch("/api/v1/auth/me/profile")
    .set("Cookie", cookieValue)
    .send({ fullName: "Cookie Updated" });
  assert.equal(csrfMissing.status, 403);

  const cookieWithCsrf = await request.patch("/api/v1/auth/me/profile")
    .set("Cookie", `${cookieValue}; pujaconnect_csrf=web-csrf-token`)
    .set("X-CSRF-Token", "web-csrf-token")
    .send({ fullName: "Cookie Updated" });
  assert.equal(cookieWithCsrf.status, 200);

  const bearerProfile = await request.patch("/api/v1/auth/me/profile")
    .set("Authorization", `Bearer ${token}`)
    .send({ fullName: "Bearer Updated" });
  assert.equal(bearerProfile.status, 200);

  const invalidBearer = await request.get("/api/v1/auth/me")
    .set("Authorization", "Bearer invalid-token");
  assert.equal(invalidBearer.status, 401);

  const expiredBearerToken = jwt.sign(
    { sub: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: -1 }
  );
  const expiredBearer = await request.get("/api/v1/auth/me")
    .set("Authorization", `Bearer ${expiredBearerToken}`);
  assert.equal(expiredBearer.status, 401);
});

test("assigned role persists in User, login, and authenticated profile", async () => {
  const passwordHash = await hashPassword("StrongPassword1!");
  const user = await User.create({
    fullName: "Persistent Role Member",
    email: "persistent-role@test.local",
    passwordHash,
    role: "MEMBER",
    accountStatus: "ACTIVE"
  });
  const admin = await User.create({
    fullName: "Persistent Role Admin",
    email: "persistent-role-admin@test.local",
    passwordHash,
    role: "ADMIN",
    accountStatus: "ACTIVE"
  });
  await Member.create({
    fullName: "Persistent Role Member",
    membershipNumber: "BC-2027-9302",
    phone: "+919876543298",
    address: "Persistent role test address",
    status: "ACTIVE",
    linkedUserId: user._id,
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });

  const changed = await request.patch(`/api/v1/auth/accounts/${user._id}`)
    .set(auth(createToken(admin)))
    .send({ role: "SECRETARY" });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.user.role, "SECRETARY");
  assert.equal((await User.findById(user._id)).role, "SECRETARY");
  const linkedMember = await Member.findOne({ linkedUserId: user._id });

  const login = await request.post("/api/v1/auth/login").send({
    email: "persistent-role@test.local",
    password: "StrongPassword1!"
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.role, "SECRETARY");

  const persisted = await User.findById(user._id);
  const me = await request.get("/api/v1/auth/me")
    .set(auth(createToken(persisted)));
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.role, "SECRETARY");
});

test("all four roles can update and protect their own profile and password", async () => {
  const passwordHash = await hashPassword("StrongPassword1!");
  for (const role of ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"]) {
    const user = await User.create({
      fullName: `${role} Settings User`,
      email: `${role.toLowerCase()}-settings@test.local`,
      passwordHash,
      role,
      phone: "+919700000009",
      phoneVerified: true,
      accountStatus: "ACTIVE"
    });
    const token = createToken(user);
    const profile = await request.patch("/api/v1/auth/me/profile")
      .set(auth(token))
      .send({ fullName: `${role} Updated`, phone: "9876543210" });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
    assert.equal(profile.body.data.user.fullName, `${role} Updated`);
    assert.equal(profile.body.data.user.role, role);
    assert.equal(profile.body.data.user.phoneVerified, false);

    const password = await request.post("/api/v1/auth/change-password")
      .set(auth(token))
      .send({ currentPassword: "StrongPassword1!", newPassword: "NewStrongPassword2!", confirmPassword: "NewStrongPassword2!" });
    assert.equal(password.status, 200);
  }

  const secondMember = await User.findOne({ email: "member-settings@test.local" });
  const anotherMember = await User.create({
    fullName: "Another Member",
    email: "another-settings@test.local",
    passwordHash,
    role: "MEMBER",
    accountStatus: "ACTIVE"
  });
  const denied = await request.patch("/api/v1/auth/me/profile")
    .set(auth(createToken(secondMember)))
    .send({ fullName: "Changed", role: "ADMIN", accountStatus: "INACTIVE" });
  assert.equal(denied.status, 400);
  assert.equal((await User.findById(anotherMember._id)).role, "MEMBER");
});

test("public member directory exposes only active committee roles and linked names/photos", async () => {
  const passwordHash = await hashPassword("StrongPassword1!");
  const admin = await User.create({
    fullName: "Public Admin",
    email: "public-admin@test.local",
    passwordHash,
    role: "ADMIN",
    accountStatus: "ACTIVE"
  });
  const secretary = await User.create({
    fullName: "Public Secretary",
    email: "public-secretary@test.local",
    passwordHash,
    role: "SECRETARY",
    accountStatus: "ACTIVE",
    profilePhotoUrl: "/uploads/profiles/secretary.jpg"
  });
  const inactive = await User.create({
    fullName: "Inactive Member",
    email: "inactive-public@test.local",
    passwordHash,
    role: "MEMBER",
    accountStatus: "INACTIVE"
  });

  await Member.create({
    fullName: "Public Secretary",
    membershipNumber: "BC-2027-9303",
    address: "Public member test address",
    status: "ACTIVE",
    linkedUserId: secretary._id,
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });
  await Member.create({
    fullName: "Unlinked Public Member",
    membershipNumber: "BC-2027-9304",
    address: "Unlinked member test address",
    status: "ACTIVE",
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });
  await Member.create({
    fullName: "Inactive Linked Member",
    membershipNumber: "BC-2027-9305",
    address: "Inactive member test address",
    status: "ACTIVE",
    linkedUserId: inactive._id,
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });

  const response = await request.get("/api/v1/members/public");
  assert.equal(response.status, 200);
  assert.equal(response.body.data.members.some((member) => member.fullName === "Public Secretary" && member.role === "SECRETARY"), true);
  assert.equal(response.body.data.members.some((member) => member.fullName === "Unlinked Public Member" && member.role === "MEMBER"), true);
  assert.equal(response.body.data.members.some((member) => member.fullName === "Inactive Member"), false);
  assert.equal(response.body.data.members.some((member) => member.role === "ADMIN"), false);
  assert.equal(response.body.data.members.some((member) => "phone" in member || "email" in member || "address" in member), false);
});

test("unsupported role assignment and authentication are rejected", async () => {
  await assert.rejects(
    User.create({
      fullName: "Unsupported User",
      email: "unsupported@test.local",
      passwordHash: "unused",
      role: "VOLUNTEER",
      accountStatus: "ACTIVE"
    }),
    /not a valid enum value/
  );

  const passwordHash = await hashPassword("TestPassword1!");
  const inserted = await User.collection.insertOne({
    fullName: "Existing Unsupported User",
    email: "existing-unsupported@test.local",
    passwordHash,
    role: "VOLUNTEER",
    accountStatus: "ACTIVE",
    tokenVersion: 0,
    preferredLanguage: "en",
    emailVerified: false,
    createdAt: new Date(),
    updatedAt: new Date()
  });

  const login = await request.post("/api/v1/auth/login").send({
    email: "existing-unsupported@test.local",
    password: "TestPassword1!"
  });
  assert.equal(login.status, 401);

  const token = createToken({
    _id: inserted.insertedId,
    role: "VOLUNTEER",
    tokenVersion: 0
  });
  const me = await request.get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`);
  assert.equal(me.status, 401);
});

test("public registration requires email and activates only after OTP verification", async () => {
  const missingEmail = await request.post("/api/v1/auth/register").send({
    fullName: "Public Member",
    phone: "",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  });
  assert.equal(missingEmail.status, 400);
  const invalidEmail = await request.post("/api/v1/auth/register").send({
    fullName: "Public Member",
    email: "invalid",
    phone: "",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  });
  assert.equal(invalidEmail.status, 400);

  const registrationInput = {
    fullName: "Public Member",
    email: "PUBLIC-MEMBER@test.local",
    phone: "",
    password: "StrongPassword1!"
  };
  await registerWithTestEmail(registrationInput);
  const pendingUser = await User.findOne({ email: "public-member@test.local" });
  assert.equal(pendingUser.accountStatus, "PENDING_VERIFICATION");
  assert.equal(pendingUser.emailVerified, false);
  assert.equal(await Member.countDocuments({ linkedUserId: pendingUser._id }), 0);
  const challenge = await EmailVerification.findOne({ userId: pendingUser._id }).select("+tokenHash");
  assert.ok(challenge);
  assert.ok(
    challenge.tokenHash === crypto.createHmac("sha256", process.env.OTP_HASH_SECRET)
      .update(deliveredRegistrationOtp)
      .digest("hex")
  );
  const beforeLogin = await request.post("/api/v1/auth/login").send({
    email: "public-member@test.local",
    password: "StrongPassword1!"
  });
  assert.equal(beforeLogin.status, 403);
  assert.equal(beforeLogin.body.code, "EMAIL_NOT_VERIFIED");
  const blockedDashboard = await request.get("/api/v1/auth/me")
    .set(auth(createToken(pendingUser)));
  assert.equal(blockedDashboard.status, 401);

  const incorrectOtp = await completeRegistration(request, "public-member@test.local", "000000");
  assert.equal(incorrectOtp.status, 400);
  assert.equal(incorrectOtp.body.message, "Verification code is incorrect");

  const verified = await completeRegistration(request, "public-member@test.local");
  assert.equal(verified.status, 201);
  assert.equal(typeof verified.body.data.token, "string");
  const registeredUser = verified.body.data.user;
  assert.ok(verified.headers["set-cookie"].some((cookie) =>
    cookie.startsWith("pujaconnect_auth=") && cookie.includes("HttpOnly")
  ));
  assert.equal(registeredUser.role, "MEMBER");
  assert.equal(registeredUser.accountStatus, "ACTIVE");
  assert.equal(registeredUser.emailVerified, true);
  assert.equal("passwordHash" in registeredUser, false);
  assert.equal(await Member.countDocuments({ linkedUserId: registeredUser.id }), 1);
  assert.equal(await EmailVerification.exists({ userId: registeredUser.id, email: "public-member@test.local" }), null);

  const admin = await User.create({
    fullName: "Members Admin",
    email: "members-admin@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "ADMIN",
    accountStatus: "ACTIVE"
  });
  const members = await request.get("/api/v1/members").set(auth(createToken(admin)));
  assert.equal(members.status, 200);
  assert.equal(members.body.data.members.some((member) => member.fullName === "Public Member"), true);
  const member = members.body.data.members.find((entry) => entry.fullName === "Public Member");
  assert.equal(member.email, "public-member@test.local");
  assert.equal(member.linkedAccount.role, "MEMBER");
  assert.equal(member.linkedAccount.accountStatus, "ACTIVE");

  const login = await request.post("/api/v1/auth/login").send({
    email: "public-member@test.local",
    password: "StrongPassword1!"
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.role, "MEMBER");
});

test("register endpoint resumes a pending account without resending or overwriting details", async () => {
  await registerWithTestEmail({
    fullName: "Original Public Member",
    email: "public-resume@test.local",
    phone: "9876543210",
    password: "StrongPassword1!"
  });
  const originalOtp = deliveredRegistrationOtp;
  const originalUser = await User.findOne({ email: "public-resume@test.local" }).select("+passwordHash");
  const challenge = await EmailVerification.findOne({ userId: originalUser._id }).select("+tokenHash");
  const originalHash = challenge.tokenHash;
  const originalSendCount = challenge.sendCount;
  challenge.resendAfter = new Date(0);
  await challenge.save();

  const response = await request.post("/api/v1/auth/register").send({
    fullName: "Replacement Name",
    email: " PUBLIC-RESUME@test.local ",
    phone: "9876543211",
    password: "DifferentPassword2!",
    confirmPassword: "DifferentPassword2!"
  });

  assert.equal(response.status, 202);
  assert.equal(response.body.code, "EMAIL_VERIFICATION_PENDING");
  assert.equal(response.body.message, "Email verification is pending.");
  assert.equal(response.body.data.verificationPending, true);
  assert.equal(response.body.data.codeSent, false);
  const unchangedUser = await User.findById(originalUser._id).select("+passwordHash");
  const unchangedChallenge = await EmailVerification.findById(challenge._id).select("+tokenHash");
  assert.equal(unchangedUser.fullName, "Original Public Member");
  assert.equal(unchangedUser.phone, "+919876543210");
  assert.equal(unchangedUser.passwordHash, originalUser.passwordHash);
  assert.equal(unchangedChallenge.tokenHash, originalHash);
  assert.equal(unchangedChallenge.sendCount, originalSendCount);
  assert.equal(await User.countDocuments({ email: "public-resume@test.local" }), 1);
  assert.equal(await Member.countDocuments({ linkedUserId: originalUser._id }), 0);

  const verified = await completeRegistration(request, "public-resume@test.local", originalOtp);
  assert.equal(verified.status, 201);
  assert.equal(await Member.countDocuments({ linkedUserId: originalUser._id }), 1);
  const originalPasswordLogin = await request.post("/api/v1/auth/login").send({
    email: "public-resume@test.local",
    password: "StrongPassword1!"
  });
  assert.equal(originalPasswordLogin.status, 200);
  const replacementPasswordLogin = await request.post("/api/v1/auth/login").send({
    email: "public-resume@test.local",
    password: "DifferentPassword2!"
  });
  assert.equal(replacementPasswordLogin.status, 401);
});

test("verification endpoint rejects an expired OTP with a client error", async () => {
  await registerWithTestEmail({
    fullName: "Expired API OTP Member",
    email: "expired-api-otp@test.local",
    phone: "",
    password: "StrongPassword1!"
  });
  const challenge = await EmailVerification.findOne({ email: "expired-api-otp@test.local" });
  challenge.expiresAt = new Date(0);
  await challenge.save();

  const response = await completeRegistration(request, "expired-api-otp@test.local");
  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Verification code has expired");
});

test("verification endpoint reports a missing OTP challenge as a client error", async () => {
  const response = await completeRegistration(request, "missing-challenge@test.local", "123456");
  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Verification code is invalid or expired");
});

test("verification logs member-write failures safely and returns a generic server error", async () => {
  await registerWithTestEmail({
    fullName: "Member Write Failure",
    email: "member-write-failure@test.local",
    phone: "",
    password: "StrongPassword1!"
  });

  const originalCreate = Member.create;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  Member.create = async () => {
    const error = new Error("Injected member persistence failure");
    error.code = "TEST_WRITE_FAILURE";
    throw error;
  };
  console.error = (entry) => loggedErrors.push(String(entry));

  let response;
  try {
    response = await completeRegistration(request, "member-write-failure@test.local");
  } finally {
    Member.create = originalCreate;
    console.error = originalConsoleError;
  }

  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { success: false, message: "Internal server error" });
  const diagnostic = loggedErrors.map((entry) => JSON.parse(entry))
    .find((entry) => entry.stage === "member.create");
  assert.ok(diagnostic);
  assert.equal(diagnostic.outcome, "error");
  assert.equal(diagnostic.errorClass, "Error");
  assert.equal(diagnostic.errorCode, "TEST_WRITE_FAILURE");
  assert.ok(diagnostic.correlationId);
  assert.ok(diagnostic.stack);
  assert.equal(JSON.stringify(diagnostic).includes("member-write-failure@test.local"), false);
  assert.equal(JSON.stringify(diagnostic).includes("Injected member persistence failure"), false);
  assert.equal(response.headers["x-correlation-id"], diagnostic.correlationId);
  assert.ok(await EmailVerification.exists({ email: "member-write-failure@test.local" }));
  assert.equal(await Member.countDocuments({ email: "member-write-failure@test.local" }), 0);
  assert.equal((await User.findOne({ email: "member-write-failure@test.local" })).accountStatus, "PENDING_VERIFICATION");

  const retried = await completeRegistration(request, "member-write-failure@test.local");
  assert.equal(retried.status, 201);
  assert.equal(await Member.countDocuments({ linkedUserId: retried.body.data.user.id }), 1);
});

test("verification logs account-update failures safely and returns a generic server error", async () => {
  await registerWithTestEmail({
    fullName: "Account Update Failure",
    email: "account-update-failure@test.local",
    phone: "",
    password: "StrongPassword1!"
  });

  const originalSave = User.prototype.save;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  User.prototype.save = function (...args) {
    if (this.email === "account-update-failure@test.local") {
      const error = new Error("Injected account persistence failure");
      error.code = "TEST_WRITE_FAILURE";
      return Promise.reject(error);
    }
    return originalSave.apply(this, args);
  };
  console.error = (entry) => loggedErrors.push(String(entry));

  let response;
  try {
    response = await completeRegistration(request, "account-update-failure@test.local");
  } finally {
    User.prototype.save = originalSave;
    console.error = originalConsoleError;
  }

  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { success: false, message: "Internal server error" });
  const diagnostic = loggedErrors.map((entry) => JSON.parse(entry))
    .find((entry) => entry.stage === "account.update");
  assert.ok(diagnostic);
  assert.equal(diagnostic.outcome, "error");
  assert.equal(diagnostic.errorClass, "Error");
  assert.equal(diagnostic.errorCode, "TEST_WRITE_FAILURE");
  assert.ok(diagnostic.correlationId);
  assert.ok(diagnostic.stack);
  assert.equal(JSON.stringify(diagnostic).includes("account-update-failure@test.local"), false);
  assert.equal(JSON.stringify(diagnostic).includes("Injected account persistence failure"), false);
  assert.ok(await EmailVerification.exists({ email: "account-update-failure@test.local" }));
  assert.equal(await Member.countDocuments({ email: "account-update-failure@test.local" }), 0);
  assert.equal((await User.findOne({ email: "account-update-failure@test.local" })).accountStatus, "PENDING_VERIFICATION");
  const retried = await completeRegistration(request, "account-update-failure@test.local");
  assert.equal(retried.status, 201);
  const members = await Member.find({ linkedUserId: retried.body.data.user.id });
  assert.equal(members.length, 1);
  assert.match(members[0].membershipNumber, /^BC-\d{4}-0001$/);
});

test("verification restores challenge and all account writes when registration audit fails", async () => {
  await registerWithTestEmail({
    fullName: "Audit Failure",
    email: "audit-failure@test.local",
    phone: "",
    password: "StrongPassword1!"
  });

  const originalCreate = AuditLog.create;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  AuditLog.create = async () => {
    const error = new Error("Injected audit persistence failure");
    error.code = "TEST_WRITE_FAILURE";
    throw error;
  };
  console.error = (entry) => loggedErrors.push(String(entry));

  let response;
  try {
    response = await completeRegistration(request, "audit-failure@test.local");
  } finally {
    AuditLog.create = originalCreate;
    console.error = originalConsoleError;
  }

  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { success: false, message: "Internal server error" });
  const diagnostic = loggedErrors.map((entry) => JSON.parse(entry))
    .find((entry) => entry.stage === "registration.audit_log");
  assert.ok(diagnostic);
  assert.equal(diagnostic.errorCode, "TEST_WRITE_FAILURE");
  assert.ok(await EmailVerification.exists({ email: "audit-failure@test.local" }));
  assert.equal(await Member.countDocuments({ email: "audit-failure@test.local" }), 0);
  assert.equal((await User.findOne({ email: "audit-failure@test.local" })).accountStatus, "PENDING_VERIFICATION");

  const retried = await completeRegistration(request, "audit-failure@test.local");
  assert.equal(retried.status, 201);
  assert.equal(await Member.countDocuments({ linkedUserId: retried.body.data.user.id }), 1);
  assert.equal(await AuditLog.countDocuments({ action: "USER_PUBLIC_REGISTRATION", targetId: retried.body.data.user.id }), 1);
});

test("linked member email conflicts are diagnosed without exposing key values or changing the record", async () => {
  const owner = await User.create({
    fullName: "Existing Account Owner",
    email: "existing-account-owner@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const existingMember = await Member.create({
    fullName: "Existing Linked Member",
    membershipNumber: "BC-2026-9101",
    email: "linked-email-conflict@test.local",
    address: "Existing address",
    status: "ACTIVE",
    linkedUserId: owner._id,
    createdBy: owner._id,
    updatedBy: owner._id
  });
  await registerWithTestEmail({
    fullName: "Conflicting Registration",
    email: "linked-email-conflict@test.local",
    phone: "",
    password: "StrongPassword1!"
  });

  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (entry) => loggedErrors.push(String(entry));
  let response;
  try {
    response = await completeRegistration(request, "linked-email-conflict@test.local");
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(response.status, 409);
  assert.equal(response.body.message, "An existing member record conflicts with this registration");
  const diagnostic = loggedErrors.map((entry) => JSON.parse(entry))
    .find((entry) => entry.stage === "member.create" && entry.errorCode === 11000);
  assert.ok(diagnostic);
  assert.deepEqual(diagnostic.keyPatternFields, ["email"]);
  assert.equal(diagnostic.indexName, "email_1");
  assert.equal(JSON.stringify(diagnostic).includes("linked-email-conflict@test.local"), false);
  assert.equal(JSON.stringify(diagnostic).includes("keyValue"), false);
  assert.ok(await EmailVerification.exists({ email: "linked-email-conflict@test.local" }));
  assert.equal(await Member.countDocuments({ email: "linked-email-conflict@test.local" }), 1);
  const unchangedMember = await Member.findById(existingMember._id);
  assert.equal(unchangedMember.linkedUserId.toString(), owner._id.toString());
  assert.equal(unchangedMember.fullName, "Existing Linked Member");
  assert.equal((await User.findOne({ email: "linked-email-conflict@test.local" })).accountStatus, "PENDING_VERIFICATION");
});

test("member phone conflicts report only safe duplicate-key metadata", async () => {
  const owner = await User.create({
    fullName: "Existing Phone Owner",
    email: "existing-phone-owner@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const existingMember = await Member.create({
    fullName: "Existing Phone Member",
    membershipNumber: "BC-2026-9102",
    email: "existing-phone-member@test.local",
    phone: "+919876543210",
    address: "Existing address",
    status: "ACTIVE",
    linkedUserId: owner._id,
    createdBy: owner._id,
    updatedBy: owner._id
  });
  await registerWithTestEmail({
    fullName: "Phone Conflict Registration",
    email: "phone-conflict@test.local",
    phone: "9876543210",
    password: "StrongPassword1!"
  });

  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (entry) => loggedErrors.push(String(entry));
  let response;
  try {
    response = await completeRegistration(request, "phone-conflict@test.local");
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(response.status, 409);
  const diagnostic = loggedErrors.map((entry) => JSON.parse(entry))
    .find((entry) => entry.stage === "member.create" && entry.errorCode === 11000);
  assert.ok(diagnostic);
  assert.deepEqual(diagnostic.keyPatternFields, ["phone"]);
  assert.equal(diagnostic.indexName, "phone_1");
  assert.equal(JSON.stringify(diagnostic).includes("+919876543210"), false);
  assert.equal(JSON.stringify(diagnostic).includes("keyValue"), false);
  assert.ok(await EmailVerification.exists({ email: "phone-conflict@test.local" }));
  assert.equal(await Member.countDocuments({ phone: "+919876543210" }), 1);
  assert.equal((await Member.findById(existingMember._id)).linkedUserId.toString(), owner._id.toString());
});

test("concurrent valid OTP submissions create only one member and audit record", async () => {
  await registerWithTestEmail({
    fullName: "Concurrent Verification",
    email: "concurrent-verification@test.local",
    phone: "",
    password: "StrongPassword1!"
  });

  const responses = await Promise.all([
    completeRegistration(request, "concurrent-verification@test.local"),
    completeRegistration(request, "concurrent-verification@test.local")
  ]);
  const successful = responses.filter((response) => response.status === 201);
  assert.equal(successful.length, 1);
  const userId = successful[0].body.data.user.id;
  assert.equal(await Member.countDocuments({ linkedUserId: userId }), 1);
  assert.equal(await AuditLog.countDocuments({ action: "USER_PUBLIC_REGISTRATION", targetId: userId }), 1);
  assert.equal(await EmailVerification.exists({ email: "concurrent-verification@test.local" }), null);
});

test("registration and verification share the configured Mongoose database and collection", async () => {
  assert.equal(EmailVerification.db, mongoose.connection);
  assert.equal(mongoose.connection.name, process.env.MONGODB_DATABASE);
  assert.equal(EmailVerification.collection.name, "emailverifications");
});

test("ADMIN members includes an unverified MEMBER account without a member record", async () => {
  const admin = await User.create({
    fullName: "Member List Admin",
    email: "member-list-admin@test.local",
    passwordHash: "unused",
    role: "ADMIN",
    accountStatus: "ACTIVE"
  });

  const satya = await User.create({
    fullName: "Satya",
    email: "satya@gmail.com",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: false
  });
  const list = await request.get("/api/v1/members?search=satya@gmail.com&page=1&limit=20")
    .set(auth(createToken(admin)));
  assert.equal(list.status, 200);
  assert.equal(list.body.data.pagination.total, 1);
  assert.equal(list.body.data.members.length, 1);
  assert.equal(list.body.data.members[0].email, "satya@gmail.com");
  assert.equal(list.body.data.members[0].linkedAccount.role, "MEMBER");
  assert.equal(list.body.data.members[0].linkedAccount.accountStatus, "ACTIVE");
  assert.equal(await Member.countDocuments({ linkedUserId: satya._id }), 0);

  const details = await request.get(`/api/v1/members/${satya._id}`)
    .set(auth(createToken(admin)));
  assert.equal(details.status, 200);
  assert.equal(details.body.data.member.email, "satya@gmail.com");
  assert.equal(details.body.data.member.linkedAccount.role, "MEMBER");

  const existingUser = await User.create({
    fullName: "Existing Linked Member",
    email: "existing-linked@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE"
  });
  await Member.create({
    fullName: "Existing Linked Member",
    membershipNumber: "BC-2027-9001",
    phone: "+919876543210",
    address: "Test address",
    status: "ACTIVE",
    linkedUserId: existingUser._id,
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });
  const paginated = await request.get("/api/v1/members?page=1&limit=1")
    .set(auth(createToken(admin)));
  assert.equal(paginated.status, 200);
  assert.equal(paginated.body.data.pagination.total, 2);
  assert.equal(paginated.body.data.members.length, 1);
});

test("all committee roles can view the directory with role-appropriate private fields", async () => {
  const passwordHash = await hashPassword("StrongPassword1!");
  const users = {};
  for (const role of ["ADMIN", "SECRETARY", "TREASURER", "MEMBER"]) {
    users[role] = await User.create({
      fullName: `${role} Directory User`,
      email: `${role.toLowerCase()}-directory@test.local`,
      passwordHash,
      role,
      accountStatus: "ACTIVE"
    });
  }
  const secondMember = await User.create({
    fullName: "Second Directory Member",
    email: "second-directory@test.local",
    passwordHash,
    role: "MEMBER",
    accountStatus: "ACTIVE"
  });
  await Member.create({
    fullName: "Directory Member",
    membershipNumber: "BC-2027-9101",
    phone: "+919876543211",
    email: "directory-member@test.local",
    address: "Directory test address",
    status: "ACTIVE",
    linkedUserId: users.MEMBER._id,
    joiningDate: new Date(),
    createdBy: users.ADMIN._id,
    updatedBy: users.ADMIN._id
  });
  await Member.create({
    fullName: "Second Directory Member",
    membershipNumber: "BC-2027-9102",
    phone: "+919876543212",
    email: "second-directory@test.local",
    address: "Second directory test address",
    status: "ACTIVE",
    linkedUserId: secondMember._id,
    joiningDate: new Date(),
    createdBy: users.ADMIN._id,
    updatedBy: users.ADMIN._id
  });

  for (const role of ["ADMIN", "SECRETARY", "TREASURER", "MEMBER"]) {
    const list = await request.get("/api/v1/members")
      .set(auth(createToken(users[role])));
    assert.equal(list.status, 200);
    assert.equal(list.body.data.members.some((member) => member.fullName === "Directory Member"), true);
    assert.equal(list.body.data.members.some((member) => member.fullName === "Second Directory Member"), true);
  }

  const filtered = await request.get("/api/v1/members?status=ACTIVE&search=Directory&page=1&limit=1")
    .set(auth(createToken(users.ADMIN)));
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.data.pagination.total, 2);
  assert.equal(filtered.body.data.members.length, 1);

  for (const role of ["ADMIN", "SECRETARY"]) {
    const privateList = await request.get("/api/v1/members")
      .set(auth(createToken(users[role])));
    const privateMember = privateList.body.data.members.find((member) => member.fullName === "Directory Member");
    assert.equal(privateMember.email, "directory-member@test.local");
    assert.equal(privateMember.phone, "+919876543211");
    assert.equal(privateMember.address, "Directory test address");
  }

  const createInput = {
    fullName: "Secretary Created Member",
    phone: "9876543213",
    email: "secretary-created@test.local",
    address: "Secretary created test address"
  };
  for (const role of ["MEMBER", "TREASURER"]) {
    const denied = await request.post("/api/v1/members")
      .set(auth(createToken(users[role])))
      .send(createInput);
    assert.equal(denied.status, 403);
  }
  const allowed = await request.post("/api/v1/members")
    .set(auth(createToken(users.SECRETARY)))
    .send(createInput);
  assert.equal(allowed.status, 201);

  const memberList = await request.get("/api/v1/members")
    .set(auth(createToken(users.MEMBER)));
  const own = memberList.body.data.members.find((member) => member.fullName === "Directory Member");
  const other = memberList.body.data.members.find((member) => member.fullName === "Second Directory Member");
  assert.equal(own.email, "directory-member@test.local");
  assert.equal(own.phone, "+919876543211");
  assert.equal(own.address, "Directory test address");
  assert.equal(other.email, undefined);
  assert.equal(other.phone, undefined);
  assert.equal(other.address, undefined);

  const treasurerList = await request.get("/api/v1/members")
    .set(auth(createToken(users.TREASURER)));
  const treasurerMember = treasurerList.body.data.members.find((member) => member.fullName === "Directory Member");
  assert.equal(treasurerMember.phone, "+919876543211");
  assert.equal(treasurerMember.email, undefined);
  assert.equal(treasurerMember.address, undefined);
});

test("dashboard total members matches the registered-member definition", async () => {
  const admin = await User.create({
    fullName: "Dashboard Admin",
    email: "dashboard-admin@test.local",
    passwordHash: "unused",
    role: "ADMIN",
    accountStatus: "ACTIVE"
  });

  const linkedMember = await User.create({
    fullName: "Linked Dashboard Member",
    email: "linked-dashboard-member@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: false
  });
  await User.create({
    fullName: "Unlinked Dashboard Member",
    email: "unlinked-dashboard-member@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: false
  });
  await User.create({
    fullName: "Inactive Dashboard Member",
    email: "inactive-dashboard-member@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "INACTIVE",
    emailVerified: false
  });
  await Member.create({
    fullName: "Linked Dashboard Member",
    membershipNumber: "BC-2027-9201",
    phone: "+919876543221",
    address: "Dashboard test address",
    status: "ACTIVE",
    linkedUserId: linkedMember._id,
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });

  const summary = await getDashboardSummary();
  assert.equal(summary.totalMembers, 3);
  assert.equal(summary.registeredMembers, 3);
  assert.equal(summary.activeMembers, 2);
  assert.equal(summary.newlyJoinedMembers, 3);
});

test("gallery uploads enforce role permissions and public approval", async () => {
  const unauthorizedUpload = await request.post("/api/v1/gallery")
    .set("Cookie", "pujaconnect_csrf=test-token")
    .set("X-CSRF-Token", "test-token")
    .attach("file", Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), {
      filename: "unauthorized.png",
      contentType: "image/png"
    });
  assert.equal(unauthorizedUpload.status, 401);

  const passwordHash = await hashPassword("StrongPassword1!");
  const users = {};
  for (const role of ["ADMIN", "SECRETARY", "TREASURER", "MEMBER"]) {
    users[role] = await User.create({
      fullName: `${role} Gallery User`,
      email: `${role.toLowerCase()}-gallery@test.local`,
      passwordHash,
      role,
      accountStatus: "ACTIVE"
    });
  }

  const uploads = {};
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  for (const role of ["ADMIN", "SECRETARY", "TREASURER", "MEMBER"]) {
    const response = await request.post("/api/v1/gallery")
      .set(auth(createToken(users[role])))
      .attach("file", png, {
        filename: `${role.toLowerCase()}.png`,
        contentType: "image/png"
      });
    assert.equal(response.status, 201);
    assert.equal(response.body.data.upload.status, "PENDING");
    assert.equal(response.body.data.upload.uploaderId, users[role]._id.toString());
    uploads[role] = response.body.data.upload;
    uploadedPaths.push(path.join(process.cwd(), "uploads", response.body.data.upload.fileUrl.split("/").pop()));
  }

  for (const role of ["ADMIN", "SECRETARY", "TREASURER", "MEMBER"]) {
    const list = await request.get("/api/v1/gallery")
      .set(auth(createToken(users[role])));
    assert.equal(list.status, 200);
    assert.equal(list.body.data.uploads.length, ["ADMIN", "SECRETARY"].includes(role) ? 4 : 1);
  }

  assert.equal((await request.get(uploads.MEMBER.fileUrl)).status, 401);
  assert.equal((await request.get(uploads.MEMBER.fileUrl).set(auth(createToken(users.MEMBER)))).status, 200);
  assert.equal((await request.get(uploads.MEMBER.fileUrl).set(auth(createToken(users.TREASURER)))).status, 403);

  const invalidType = await request.post("/api/v1/gallery")
    .set(auth(createToken(users.MEMBER)))
    .attach("file", Buffer.from("not-an-image"), {
      filename: "invalid.txt",
      contentType: "text/plain"
    });
  assert.equal(invalidType.status, 400);

  const oversized = await request.post("/api/v1/gallery")
    .set(auth(createToken(users.MEMBER)))
    .attach("file", Buffer.alloc(10 * 1024 * 1024 + 1), {
      filename: "oversized.png",
      contentType: "image/png"
    });
  assert.equal(oversized.status, 400);

  const deniedModeration = await request.patch(`/api/v1/gallery/${uploads.MEMBER.id}/status`)
    .set(auth(createToken(users.TREASURER)))
    .send({ status: "APPROVED" });
  assert.equal(deniedModeration.status, 403);

  const approved = await request.patch(`/api/v1/gallery/${uploads.MEMBER.id}/status`)
    .set(auth(createToken(users.SECRETARY)))
    .send({ status: "APPROVED" });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.upload.status, "APPROVED");
  assert.equal(approved.body.data.upload.reviewedById, users.SECRETARY._id.toString());
  assert.ok(approved.body.data.upload.reviewedAt);
  assert.equal((await request.get(uploads.MEMBER.fileUrl)).status, 200);
  assert.equal(await Notification.countDocuments({
    recipient: users.MEMBER._id,
    type: "GALLERY_UPLOAD_APPROVED",
    relatedEntityId: uploads.MEMBER.id
  }), 1);

  const rejected = await request.patch(`/api/v1/gallery/${uploads.TREASURER.id}/status`)
    .set(auth(createToken(users.ADMIN)))
    .send({ status: "REJECTED", rejectionReason: "Test rejection" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.upload.status, "REJECTED");
  assert.equal(rejected.body.data.upload.reviewedById, users.ADMIN._id.toString());
  assert.equal(rejected.body.data.upload.rejectionReason, "Test rejection");
  assert.equal(await Notification.countDocuments({
    recipient: users.TREASURER._id,
    type: "GALLERY_UPLOAD_REJECTED",
    relatedEntityId: uploads.TREASURER.id
  }), 1);

  const publicGallery = await request.get("/api/v1/gallery/public");
  assert.equal(publicGallery.status, 200);
  assert.equal(publicGallery.body.data.uploads.some((item) => item.id === uploads.MEMBER.id), true);
  assert.equal(publicGallery.body.data.uploads.some((item) => item.id === uploads.TREASURER.id), false);

  const foreignDelete = await request.delete(`/api/v1/gallery/${uploads.ADMIN.id}`)
    .set(auth(createToken(users.MEMBER)));
  assert.equal(foreignDelete.status, 403);

  const ownDelete = await request.delete(`/api/v1/gallery/${uploads.MEMBER.id}`)
    .set(auth(createToken(users.MEMBER)));
  assert.equal(ownDelete.status, 200);

  const adminDelete = await request.delete(`/api/v1/gallery/${uploads.SECRETARY.id}`)
    .set(auth(createToken(users.ADMIN)));
  assert.equal(adminDelete.status, 200);

  const secretaryDelete = await request.delete(`/api/v1/gallery/${uploads.TREASURER.id}`)
    .set(auth(createToken(users.SECRETARY)));
  assert.equal(secretaryDelete.status, 200);
});

test("gallery batches return per-file outcomes and deduplicate reviewer notices", async () => {
  const passwordHash = await hashPassword("StrongPassword1!");
  const admin = await User.create({
    fullName: "Gallery Admin",
    email: "gallery-admin@test.local",
    passwordHash,
    role: "ADMIN"
  });
  const secretary = await User.create({
    fullName: "Gallery Secretary",
    email: "gallery-secretary@test.local",
    passwordHash,
    role: "SECRETARY"
  });
  const member = await User.create({
    fullName: "Gallery Member",
    email: "gallery-member@test.local",
    passwordHash,
    role: "MEMBER"
  });
  const batchId = "d1f6bca8-8769-48b5-a3a1-a3cbfc3c60d1";
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const webm = Buffer.from("1a45dfa300000000", "hex");

  const batch = await request.post("/api/v1/gallery")
    .set(auth(createToken(member)))
    .field("batchId", batchId)
    .attach("files", png, { filename: "one.png", contentType: "image/png" })
    .attach("files", webm, { filename: "two.webm", contentType: "video/webm" })
    .attach("files", Buffer.from("not an image"), { filename: "bad.jpg", contentType: "image/jpeg" });

  assert.equal(batch.status, 201);
  assert.deepEqual(batch.body.data.results.map((result) => result.success), [true, true, false]);
  assert.equal(batch.body.data.uploads.length, 2);
  assert.equal(batch.body.data.uploads[0].status, "PENDING");
  assert.equal(batch.body.data.uploads[1].mediaType, "VIDEO");
  assert.equal(batch.body.data.uploads.every((item) => item.batchId === batchId), true);
  uploadedPaths.push(...batch.body.data.uploads.map((item) => path.join(process.cwd(), "uploads", item.fileUrl.split("/").pop())));
  assert.equal(await Notification.countDocuments({ recipient: admin._id, type: "GALLERY_UPLOAD_SUBMITTED" }), 1);
  assert.equal(await Notification.countDocuments({ recipient: secretary._id, type: "GALLERY_UPLOAD_SUBMITTED" }), 1);

  const repeated = await request.post("/api/v1/gallery")
    .set(auth(createToken(member)))
    .field("batchId", batchId)
    .attach("files", png, { filename: "three.png", contentType: "image/png" });
  assert.equal(repeated.status, 409);
  assert.equal(await Notification.countDocuments({ recipient: admin._id, type: "GALLERY_UPLOAD_SUBMITTED" }), 1);
  assert.equal(await Notification.countDocuments({ recipient: secretary._id, type: "GALLERY_UPLOAD_SUBMITTED" }), 1);

  const invalid = await request.post("/api/v1/gallery")
    .set(auth(createToken(member)))
    .attach("files", Buffer.from("spoofed"), { filename: "spoofed.png", contentType: "image/png" });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.data.results[0].success, false);

  let overLimitRequest = request.post("/api/v1/gallery").set(auth(createToken(member)));
  for (let index = 0; index < 11; index += 1) {
    overLimitRequest = overLimitRequest.attach("files", png, { filename: `file-${index}.png`, contentType: "image/png" });
  }
  const overLimit = await overLimitRequest;
  assert.equal(overLimit.status, 400);
});

test("public registration delivery failure remains pending; unavailable delivery remains surfaced", async () => {
  const valid = {
    fullName: "Registration User",
    email: "registration@test.local",
    phone: "9876543211",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  };
  const registration = await request.post("/api/v1/auth/register").send(valid);
  assert.equal(registration.status, 503);
  assert.equal(registration.body.code, "EMAIL_PROVIDER_DISABLED");
  const pending = await User.findOne({ email: valid.email });
  assert.equal(pending.accountStatus, "PENDING_VERIFICATION");
  assert.equal(pending.emailVerified, false);
  const retry = await request.post("/api/v1/auth/register").send(valid);
  assert.equal(retry.status, 503);
  assert.equal(retry.body.code, "EMAIL_PROVIDER_DISABLED");
  assert.equal(await User.countDocuments({ email: valid.email }), 1);
  assert.equal((await request.post("/api/v1/auth/register").send({ ...valid, email: "invalid-email" })).status, 400);
  assert.equal((await request.post("/api/v1/auth/register").send({ ...valid, email: "weak@test.local", password: "weak", confirmPassword: "weak" })).status, 400);
  assert.equal((await request.post("/api/v1/auth/register").send({ ...valid, email: "injected@test.local", role: "ADMIN" })).status, 400);
  assert.equal((await request.post("/api/v1/auth/register").send({ ...valid, email: "mismatch@test.local", confirmPassword: "DifferentPassword1!" })).status, 400);
});

test("ADMIN can promote and demote supported roles while unauthorized users cannot", async () => {
  const admin = await User.create({
    fullName: "Admin Actor",
    email: "admin-actor@test.local",
    passwordHash: "unused",
    role: "ADMIN",
    accountStatus: "ACTIVE"
  });
  const member = await User.create({
    fullName: "Managed Member",
    email: "managed-member@test.local",
    passwordHash: "unused",
    role: "MEMBER",
    accountStatus: "ACTIVE"
  });
  const adminToken = createToken(admin);
  const memberToken = createToken(member);
  await Member.create({
    fullName: "Managed Member",
    membershipNumber: "BC-2027-9301",
    phone: "+919876543299",
    address: "Role update test address",
    status: "ACTIVE",
    linkedUserId: member._id,
    joiningDate: new Date(),
    createdBy: admin._id,
    updatedBy: admin._id
  });

  const promote = await request.patch(`/api/v1/auth/accounts/${member._id}`)
    .set(auth(adminToken))
    .send({ role: "TREASURER" });
  assert.equal(promote.status, 200);
  assert.equal(promote.body.data.user.role, "TREASURER");
  assert.equal((await User.findById(member._id)).role, "TREASURER");

  const demote = await request.patch(`/api/v1/auth/accounts/${member._id}`)
    .set(auth(adminToken))
    .send({ role: "MEMBER" });
  assert.equal(demote.status, 200);
  assert.equal(demote.body.data.user.role, "MEMBER");

  const byMemberRecordId = await request.patch(`/api/v1/auth/accounts/${await Member.findOne({ linkedUserId: member._id }).then((item) => item._id)}`)
    .set(auth(adminToken))
    .send({ role: "SECRETARY" });
  assert.equal(byMemberRecordId.status, 200);
  assert.equal(byMemberRecordId.body.data.user.role, "SECRETARY");
  assert.equal((await Member.findById(await Member.findOne({ linkedUserId: member._id }).then((item) => item._id)).populate("linkedUserId", "role")).linkedUserId.role, "SECRETARY");

  const crossAssign = await request.patch(`/api/v1/auth/accounts/${member._id}`)
    .set(auth(adminToken))
    .send({ role: "TREASURER" });
  assert.equal(crossAssign.status, 200);
  assert.equal(crossAssign.body.data.user.role, "TREASURER");
  const roleNotices = await Notification.find({ recipient: member._id, type: "USER_ROLE_CHANGED" });
  assert.equal(roleNotices.length, 4);
  assert.equal(roleNotices.some((notice) => notice.message.includes("TREASURER")), true);

  const freshMemberToken = createToken(await User.findById(member._id));
  const unauthorized = await request.patch(`/api/v1/auth/accounts/${member._id}`)
    .set(auth(freshMemberToken))
    .send({ role: "SECRETARY" });
  assert.equal(unauthorized.status, 403);

  const selfDeactivation = await request.patch(`/api/v1/auth/accounts/${admin._id}`)
    .set(auth(adminToken))
    .send({ accountStatus: "INACTIVE" });
  assert.equal(selfDeactivation.status, 403);
});

test("forgot-password response is generic and reset routes enforce the shared request limit", async () => {
  const user = await User.create({
    fullName: "Reset Request Member",
    email: "reset-request@test.local",
    passwordHash: await hashPassword("StrongPassword1!"),
    role: "MEMBER",
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  const unknown = await request.post("/api/v1/auth/forgot-password")
    .send({ email: "unregistered-reset@test.local" });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.message, "If the account exists, password reset instructions have been prepared.");
  assert.equal(unknown.body.developmentResetToken, undefined);

  const envKeys = [
    "NODE_ENV",
    "EMAIL_PROVIDER",
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_OAUTH_REFRESH_TOKEN",
    "EMAIL_FROM_ADDRESS",
    "PUBLIC_WEBSITE_URL"
  ];
  const originalEnv = Object.fromEntries(envKeys.map((key) => [key, env[key]]));
  const originalFetch = globalThis.fetch;
  const originalSetCredentials = OAuth2Client.prototype.setCredentials;
  const originalGetAccessToken = OAuth2Client.prototype.getAccessToken;
  env.NODE_ENV = "production";
  env.EMAIL_PROVIDER = "gmail-api";
  env.GOOGLE_OAUTH_CLIENT_ID = "test-client-id";
  env.GOOGLE_OAUTH_CLIENT_SECRET = "test-client-secret";
  env.GOOGLE_OAUTH_REFRESH_TOKEN = "test-refresh-token";
  env.EMAIL_FROM_ADDRESS = "sender@gmail.com";
  env.PUBLIC_WEBSITE_URL = "https://pujaconnect.example";
  OAuth2Client.prototype.setCredentials = function () {};
  OAuth2Client.prototype.getAccessToken = async function () { return { token: "mock-access-token" }; };
  globalThis.fetch = async (url) => {
    assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    return { ok: true, async json() { return { id: "mock-message-id" }; } };
  };
  let registered;
  try {
    registered = await request.post("/api/v1/auth/forgot-password")
      .send({ email: user.email });
  } finally {
    globalThis.fetch = originalFetch;
    OAuth2Client.prototype.setCredentials = originalSetCredentials;
    OAuth2Client.prototype.getAccessToken = originalGetAccessToken;
    for (const key of envKeys) env[key] = originalEnv[key];
  }

  assert.equal(registered.status, 200);
  assert.equal(registered.body.message, "Password reset instructions have been sent to r****t@test.local. Please check your inbox and spam folder. The reset link expires in 30 minutes.");
  assert.equal(registered.body.data.maskedEmail, "r****t@test.local");
  assert.equal(JSON.stringify(registered.body).includes(user.email), false);
  assert.equal(registered.body.developmentResetToken, undefined);
  assert.equal(registered.body.resetUrl, undefined);
  const { developmentResetToken } = await requestPasswordReset(user.email);
  const reset = await request.post("/api/v1/auth/reset-password").send({
    token: developmentResetToken,
    password: "manoj123"
  });
  assert.equal(reset.status, 200);
  const updatedUser = await User.findById(user._id).select("+passwordHash");
  assert.equal(await verifyPassword("manoj123", updatedUser.passwordHash), true);

  for (let index = 0; index < 2; index += 1) {
    const additionalUnknown = await request.post("/api/v1/auth/forgot-password")
      .send({ email: `unknown-${index}@test.local` });
    assert.equal(additionalUnknown.status, 200);
    assert.equal(additionalUnknown.body.message, unknown.body.message);
  }
  const overLimit = await request.post("/api/v1/auth/reset-password")
    .send({ token: "invalid-reset-token-with-enough-length", password: "NewStrongPassword2!" });
  assert.equal(overLimit.status, 429);
});
