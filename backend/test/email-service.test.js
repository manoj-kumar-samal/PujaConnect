import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { OAuth2Client } from "google-auth-library";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";
process.env.EMAIL_PROVIDER = "gmail-api";
process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client-id";
process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-client-secret";
process.env.GOOGLE_OAUTH_REFRESH_TOKEN = "test-refresh-token";
process.env.EMAIL_FROM_ADDRESS = "pujaconnect.test@gmail.com";

const { EmailVerification } = await import("../src/models/EmailVerification.js");
const { User } = await import("../src/models/User.js");
const {
  isEmailConfigured,
  requestEmailVerification,
  sendGmailVerificationEmail,
  sendGmailPasswordReset,
  sendGmailRegistrationOtp,
  sendTransactionalEmail,
  verifyEmailToken
} = await import("../src/services/email.service.js");

let mongod;

const gmailConfig = {
  EMAIL_PROVIDER: "gmail-api",
  GOOGLE_OAUTH_CLIENT_ID: "test-client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret",
  GOOGLE_OAUTH_REFRESH_TOKEN: "test-refresh-token",
  EMAIL_FROM_ADDRESS: "sender@gmail.com"
};

function decodedMimeBody(message) {
  return [...message.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/g)]
    .map(([, body]) => Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8"))
    .join("\n");
}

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

test("Gmail API delivery refreshes OAuth credentials and sends a MIME message over HTTPS", async () => {
  let tokenRefreshRequest;
  let requestUrl;
  let requestOptions;
  const result = await sendGmailVerificationEmail({
    to: "member@example.test",
    verificationUrl: "https://puja-connect.example/verify-email?token=test-token",
    config: gmailConfig,
    oauthClientFactory: (clientId, clientSecret) => {
      assert.equal(clientId, gmailConfig.GOOGLE_OAUTH_CLIENT_ID);
      assert.equal(clientSecret, gmailConfig.GOOGLE_OAUTH_CLIENT_SECRET);
      const client = new OAuth2Client(clientId, clientSecret);
      client.transporter.request = async (options) => {
        tokenRefreshRequest = options;
        return {
          data: { access_token: "mock-access-token", expires_in: 3600, token_type: "Bearer" }
        };
      };
      return client;
    },
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return { ok: true, async json() { return { id: "mock-message-id" }; } };
    }
  });

  assert.equal(isEmailConfigured(gmailConfig), true);
  assert.equal(isEmailConfigured({ ...gmailConfig, EMAIL_PROVIDER: "disabled" }), false);
  assert.equal(tokenRefreshRequest.url, "https://oauth2.googleapis.com/token");
  assert.equal(tokenRefreshRequest.data.get("grant_type"), "refresh_token");
  assert.equal(tokenRefreshRequest.data.get("refresh_token"), gmailConfig.GOOGLE_OAUTH_REFRESH_TOKEN);
  assert.equal(requestUrl, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
  assert.equal(requestOptions.method, "POST");
  assert.equal(requestOptions.headers.Authorization, "Bearer mock-access-token");
  assert.equal(requestOptions.headers["Content-Type"], "application/json");
  const rawMessage = JSON.parse(requestOptions.body).raw;
  const mimeMessage = Buffer.from(rawMessage, "base64url").toString("utf8");
  const decodedBody = decodedMimeBody(mimeMessage);
  assert.match(mimeMessage, /From: sender@gmail\.com/);
  assert.match(mimeMessage, /To: member@example\.test/);
  assert.match(decodedBody, /Verify your PujaConnect email/);
  assert.match(decodedBody, /expires in 30 minutes/);
  assert.deepEqual(result, { accepted: ["member@example.test"], rejected: [] });
});

test("registration OTP email uses Gmail API and states the five-minute expiry", async () => {
  let message;
  await sendGmailRegistrationOtp({
    to: "member@example.test",
    otp: "123456",
    config: gmailConfig,
    oauthClientFactory: () => ({
      setCredentials() {},
      async getAccessToken() { return { token: "mock-access-token" }; }
    }),
    fetchImpl: async (_url, options) => {
      message = Buffer.from(JSON.parse(options.body).raw, "base64url").toString("utf8");
      return { ok: true, async json() { return { id: "mock-message-id" }; } };
    }
  });
  assert.match(message, /To: member@example\.test/);
  const decodedBody = decodedMimeBody(message);
  assert.match(decodedBody, /123456/);
  assert.match(decodedBody, /expires in 5 minutes/);
});

test("password reset email uses Gmail API and includes the configured expiry", async () => {
  let message;
  await sendGmailPasswordReset({
    to: "member@example.test",
    resetUrl: "https://puja-connect.example/reset-password?token=secure-reset-token",
    config: { ...gmailConfig, PASSWORD_RESET_EXPIRES_MINUTES: 45 },
    oauthClientFactory: () => ({
      setCredentials() {},
      async getAccessToken() { return { token: "mock-access-token" }; }
    }),
    fetchImpl: async (_url, options) => {
      message = Buffer.from(JSON.parse(options.body).raw, "base64url").toString("utf8");
      return { ok: true, async json() { return { id: "mock-message-id" }; } };
    }
  });
  assert.match(message, /To: member@example\.test/);
  const decodedBody = decodedMimeBody(message);
  assert.match(decodedBody, /secure-reset-token/);
  assert.match(decodedBody, /expires in 45 minutes/);
});

test("Gmail API delivery surfaces only a sanitized HTTP failure code", async () => {
  await assert.rejects(
    sendTransactionalEmail({
      to: "member@example.test",
      subject: "Test",
      text: "Test",
      html: "<p>Test</p>",
      oauthClientFactory: () => ({
        setCredentials() {},
        async getAccessToken() { return { token: "mock-access-token" }; }
      }),
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        async text() { return "sensitive provider response"; }
      })
    }),
    (error) => {
      assert.equal(error.code, "GMAIL_API_HTTP_503");
      assert.equal(error.message, "Gmail API rejected the email request");
      return true;
    }
  );
});

test("Gmail API sends PDF receipt attachments as MIME base64 parts", async () => {
  let rawMessage;
  await sendTransactionalEmail({
    to: "member@example.test",
    subject: "Receipt BPC-2027-0001",
    text: "Your receipt is attached.",
    html: "<p>Your receipt is attached.</p>",
    attachments: [{
      filename: "BPC-2027-0001.pdf",
      content: Buffer.from("%PDF-test"),
      contentType: "application/pdf"
    }],
    config: gmailConfig,
    oauthClientFactory: () => ({
      setCredentials() {},
      async getAccessToken() { return { token: "mock-access-token" }; }
    }),
    fetchImpl: async (_url, options) => {
      rawMessage = Buffer.from(JSON.parse(options.body).raw, "base64url").toString("utf8");
      return { ok: true, async json() { return { id: "mock-message-id" }; } };
    }
  });
  assert.match(rawMessage, /multipart\/mixed/);
  assert.match(rawMessage, /Content-Type: application\/pdf; name="BPC-2027-0001\.pdf"/);
  assert.match(rawMessage, /Content-Disposition: attachment; filename="BPC-2027-0001\.pdf"/);
  assert.match(rawMessage, /JVBERi10ZXN0/);
});

test("Gmail API rejects invalid or oversized attachments before sending", async () => {
  let apiCalled = false;
  const options = {
    to: "member@example.test",
    subject: "Receipt",
    text: "Receipt attached.",
    html: "<p>Receipt attached.</p>",
    config: gmailConfig,
    oauthClientFactory: () => ({
      setCredentials() {},
      async getAccessToken() { return { token: "mock-access-token" }; }
    }),
    fetchImpl: async () => {
      apiCalled = true;
      return { ok: true, async json() { return { id: "mock-message-id" }; } };
    }
  };

  await assert.rejects(
    sendTransactionalEmail({
      ...options,
      attachments: [{ filename: "receipt.pdf", content: "", contentType: "application/pdf" }]
    }),
    (error) => error.code === "EMAIL_ATTACHMENT_INVALID"
  );
  await assert.rejects(
    sendTransactionalEmail({
      ...options,
      attachments: [{
        filename: "receipt.pdf",
        content: Buffer.alloc(10 * 1024 * 1024 + 1),
        contentType: "application/pdf"
      }]
    }),
    (error) => error.code === "EMAIL_ATTACHMENTS_TOO_LARGE"
  );
  assert.equal(apiCalled, false);
});

test("OAuth refresh failures prevent sending and preserve the provider error code", async () => {
  let apiCalled = false;
  await assert.rejects(
    sendTransactionalEmail({
      to: "member@example.test",
      subject: "Test",
      text: "Test",
      html: "<p>Test</p>",
      config: gmailConfig,
      oauthClientFactory: () => ({
        setCredentials() {},
        async getAccessToken() {
          throw Object.assign(new Error("refresh token rejected"), { code: "invalid_grant" });
        }
      }),
      fetchImpl: async () => { apiCalled = true; }
    }),
    /refresh token rejected/
  );
  assert.equal(apiCalled, false);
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
        throw Object.assign(new Error("Provider error with sensitive credentials"), { code: "EAUTH" });
      }
    });
  } finally {
    console.error = originalError;
  }

  assert.ok(token);
  const failureLog = JSON.stringify(loggedMessages);
  assert.match(failureLog, /"provider":"gmail-api"/);
  assert.match(failureLog, /"status":"failed"/);
  assert.match(failureLog, /"code":"EAUTH"/);
  assert.equal(failureLog.includes("sensitive credentials"), false);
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

test("logs Gmail API acceptance without exposing the recipient or verification token", async () => {
  const user = await User.create({
    fullName: "Gmail API Accepted Member",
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
        ...gmailConfig,
        PUBLIC_WEBSITE_URL: "https://pujaconnect.example",
        NODE_ENV: "test"
      },
      sendEmail: async () => ({ accepted: ["accepted-email@example.test"], rejected: [] })
    });
  } finally {
    console.info = originalInfo;
  }

  const successLog = JSON.stringify(logs);
  assert.match(successLog, /"provider":"gmail-api"/);
  assert.match(successLog, /"status":"accepted"/);
  assert.equal(successLog.includes("accepted-email@example.test"), false);
  assert.equal(successLog.includes(token), false);
});

test("does not log Gmail API success when the provider rejects the recipient", async () => {
  const user = await User.create({
    fullName: "Gmail API Rejected Member",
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
        ...gmailConfig,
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
  assert.match(rejectionLog, /"code":"GMAIL_API_RECIPIENT_REJECTED"/);
  assert.equal(rejectionLog.includes("rejected-email@example.test"), false);
});

test("logs disabled email as skipped rather than successful Gmail API acceptance", async () => {
  const user = await User.create({
    fullName: "Email Disabled Member",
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
