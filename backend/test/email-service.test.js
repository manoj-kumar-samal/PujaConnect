import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";
process.env.EMAIL_PROVIDER = "gmail";
process.env.GMAIL_SMTP_USER = "pujaconnect.test@gmail.com";
process.env.GMAIL_SMTP_APP_PASSWORD = "test-only-app-password";
process.env.EMAIL_FROM_ADDRESS = "pujaconnect.test@gmail.com";

const { EmailVerification } = await import("../src/models/EmailVerification.js");
const { User } = await import("../src/models/User.js");
const {
  isEmailConfigured,
  requestEmailVerification,
  sendGmailVerificationEmail,
  sendGmailRegistrationOtp,
  sendTransactionalEmail,
  verifyEmailToken
} = await import("../src/services/email.service.js");

let mongod;

before(async () => {
  mongod = await MongoMemoryServer.create({
    binary: { version: "7.0.24" },
    instance: { launchTimeout: 60_000 }
  });
  await mongoose.connect(mongod.getUri());
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

test("Gmail delivery uses SMTP port 587 with required STARTTLS and backend credentials", async () => {
  let transportOptions;
  let message;
  let closed = false;
  const config = {
    EMAIL_PROVIDER: "gmail",
    GMAIL_SMTP_USER: "sender@gmail.com",
    GMAIL_SMTP_APP_PASSWORD: "test-app-password",
    EMAIL_FROM_ADDRESS: "sender@gmail.com"
  };
  assert.equal(isEmailConfigured(config), true);
  assert.equal(isEmailConfigured({ ...config, EMAIL_PROVIDER: "disabled" }), false);

  await sendGmailVerificationEmail({
    to: "member@example.test",
    verificationUrl: "https://puja-connect.example/verify-email?token=sample",
    config,
    transportFactory: (options) => {
      transportOptions = options;
      return {
        async sendMail(payload) {
          message = payload;
          return { messageId: "smtp-message-id" };
        },
        close() {
          closed = true;
        }
      };
    }
  });

  assert.equal(transportOptions.host, "smtp.gmail.com");
  assert.equal(transportOptions.port, 587);
  assert.equal(transportOptions.secure, false);
  assert.equal(transportOptions.requireTLS, true);
  assert.deepEqual(transportOptions.auth, { user: config.GMAIL_SMTP_USER, pass: config.GMAIL_SMTP_APP_PASSWORD });
  assert.equal(message.from, config.EMAIL_FROM_ADDRESS);
  assert.equal(message.to, "member@example.test");
  assert.match(message.text, /expires in 30 minutes/);
  assert.match(message.html, /verify-email/);
  assert.equal(closed, true);
});

test("registration OTP email uses Gmail transport and states the five-minute expiry", async () => {
  let message;
  await sendGmailRegistrationOtp({
    to: "member@example.test",
    otp: "123456",
    config: {
      EMAIL_PROVIDER: "gmail",
      GMAIL_SMTP_USER: "sender@gmail.com",
      GMAIL_SMTP_APP_PASSWORD: "test-app-password",
      EMAIL_FROM_ADDRESS: "sender@gmail.com"
    },
    transportFactory: () => ({
      async sendMail(payload) {
        message = payload;
        return { accepted: ["member@example.test"], rejected: [] };
      },
      close() {}
    })
  });
  assert.equal(message.to, "member@example.test");
  assert.match(message.text, /123456/);
  assert.match(message.text, /expires in 5 minutes/);
});

test("transactional email reports SMTP transport failures to its caller", async () => {
  await assert.rejects(
    sendTransactionalEmail({
      to: "member@example.test",
      subject: "Test",
      text: "Test",
      html: "<p>Test</p>",
      transportFactory: () => ({
        async sendMail() {
          throw Object.assign(new Error("SMTP authentication failed"), { code: "EAUTH" });
        },
        close() {}
      })
    }),
    /SMTP authentication failed/
  );
});

test("verification email delivery failure does not break email change or verify the address", async () => {
  const user = await User.create({
    fullName: "Email Change Member",
    email: "old-email@example.test",
    phone: "+919876543210",
    phoneVerified: true,
    passwordHash: "unused"
  });
  const originalError = console.error;
  const loggedMessages = [];
  console.error = (...args) => { loggedMessages.push(args); };
  let token;
  try {
    token = await requestEmailVerification(user._id, "new-email@example.test", {
      sendEmail: async () => {
        throw Object.assign(new Error("SMTP error with test-only-app-password"), { code: "EAUTH" });
      }
    });
  } finally {
    console.error = originalError;
  }

  assert.ok(token);
  const failureLog = JSON.stringify(loggedMessages);
  assert.match(failureLog, /"provider":"gmail"/);
  assert.match(failureLog, /"status":"failed"/);
  assert.match(failureLog, /"code":"EAUTH"/);
  assert.equal(failureLog.includes("test-only-app-password"), false);
  assert.equal(failureLog.includes("new-email@example.test"), false);
  assert.equal(failureLog.includes(token), false);
  const updatedUser = await User.findById(user._id);
  assert.equal(updatedUser.email, "new-email@example.test");
  assert.equal(updatedUser.emailVerified, false);
  const pendingVerification = await EmailVerification.findOne({ userId: user._id });
  assert.equal(pendingVerification.email, "new-email@example.test");
  assert.ok(pendingVerification.expiresAt > new Date());

  assert.equal(await verifyEmailToken(token), "new-email@example.test");
  assert.equal((await User.findById(user._id)).emailVerified, true);
});

test("logs SMTP acceptance without exposing the recipient or verification token", async () => {
  const user = await User.create({
    fullName: "SMTP Accepted Member",
    email: "accepted-email@example.test",
    phone: "+919876543211",
    phoneVerified: true,
    passwordHash: "unused"
  });
  const logs = [];
  const originalInfo = console.info;
  console.info = (...args) => { logs.push(args); };
  let token;
  try {
    token = await requestEmailVerification(user._id, user.email, {
      config: {
        EMAIL_PROVIDER: "gmail",
        GMAIL_SMTP_USER: "sender@gmail.com",
        GMAIL_SMTP_APP_PASSWORD: "test-only-app-password",
        EMAIL_FROM_ADDRESS: "sender@gmail.com",
        PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
        NODE_ENV: "test"
      },
      sendEmail: async () => ({ accepted: ["accepted-email@example.test"], rejected: [] })
    });
  } finally {
    console.info = originalInfo;
  }

  const successLog = JSON.stringify(logs);
  assert.match(successLog, /"provider":"gmail"/);
  assert.match(successLog, /"status":"accepted"/);
  assert.equal(successLog.includes("accepted-email@example.test"), false);
  assert.equal(successLog.includes("test-only-app-password"), false);
  assert.equal(successLog.includes(token), false);
});

test("does not log SMTP success when the provider rejects the recipient", async () => {
  const user = await User.create({
    fullName: "SMTP Rejected Member",
    email: "rejected-email@example.test",
    phone: "+919876543214",
    phoneVerified: true,
    passwordHash: "unused"
  });
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => { logs.push(args); };
  try {
    await requestEmailVerification(user._id, user.email, {
      config: {
        EMAIL_PROVIDER: "gmail",
        GMAIL_SMTP_USER: "sender@gmail.com",
        GMAIL_SMTP_APP_PASSWORD: "test-only-app-password",
        EMAIL_FROM_ADDRESS: "sender@gmail.com",
        PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
        NODE_ENV: "test"
      },
      sendEmail: async () => ({ accepted: [], rejected: ["rejected-email@example.test"] })
    });
  } finally {
    console.error = originalError;
  }

  const rejectionLog = JSON.stringify(logs);
  assert.match(rejectionLog, /"status":"rejected"/);
  assert.match(rejectionLog, /"code":"SMTP_RECIPIENT_REJECTED"/);
  assert.equal(rejectionLog.includes("rejected-email@example.test"), false);
});

test("logs disabled email as skipped rather than successful SMTP acceptance", async () => {
  const user = await User.create({
    fullName: "SMTP Disabled Member",
    email: "disabled-email@example.test",
    phone: "+919876543212",
    phoneVerified: true,
    passwordHash: "unused"
  });
  const logs = [];
  const originalWarn = console.warn;
  console.warn = (...args) => { logs.push(args); };
  try {
    await requestEmailVerification(user._id, user.email, {
      config: {
        EMAIL_PROVIDER: "disabled",
        PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
        NODE_ENV: "test"
      },
      sendEmail: async () => {
        throw new Error("Email sender must not run when disabled");
      }
    });
  } finally {
    console.warn = originalWarn;
  }

  const skippedLog = JSON.stringify(logs);
  assert.match(skippedLog, /"status":"skipped"/);
  assert.match(skippedLog, /"reason":"provider_disabled"/);
  assert.equal(skippedLog.includes("disabled-email@example.test"), false);
  assert.equal(skippedLog.includes("accepted"), false);
});

test("expired email verification tokens remain invalid", async () => {
  const user = await User.create({
    fullName: "Expired Token Member",
    email: "expired-email@example.test",
    phone: "+919876543213",
    phoneVerified: true,
    passwordHash: "unused"
  });
  const originalWarn = console.warn;
  console.warn = () => {};
  let token;
  try {
    token = await requestEmailVerification(user._id, user.email, {
      config: {
        EMAIL_PROVIDER: "disabled",
        PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
        NODE_ENV: "test"
      }
    });
  } finally {
    console.warn = originalWarn;
  }
  const verification = await EmailVerification.findOne({ userId: user._id });
  verification.expiresAt = new Date(Date.now() - 1);
  await verification.save();

  await assert.rejects(verifyEmailToken(token), /invalid or expired/);
  assert.equal((await User.findById(user._id)).emailVerified, false);
});
