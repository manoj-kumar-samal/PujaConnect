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
process.env.SMS_PROVIDER = "disabled";
delete process.env.MSG91_AUTH_KEY;
delete process.env.MSG91_NOTIFICATION_FLOW_ID;

const { User } = await import("../src/models/User.js");
const { Notification } = await import("../src/models/Notification.js");
const { SmsDelivery } = await import("../src/models/SmsDelivery.js");
const { enqueueSmsForNotification, isSmsConfigured, processSmsQueueBatch } = await import("../src/services/sms.service.js");

let mongod;

const config = {
  SMS_PROVIDER: "msg91",
  MSG91_AUTH_KEY: "test-auth-key",
  MSG91_NOTIFICATION_FLOW_ID: "test-flow",
  PUBLIC_WEBSITE_URL: "https://puja-connect-two.vercel.app"
};

async function createNotification(recipientId, suffix) {
  return Notification.create({
    recipient: recipientId,
    sender: new mongoose.Types.ObjectId(),
    type: "TASK_ASSIGNED",
    title: "Task assigned",
    message: `Prepare items ${suffix}`,
    relatedEntityType: "Task",
    relatedEntityId: new mongoose.Types.ObjectId(),
    actionUrl: "/dashboard/my-tasks",
    dedupeKey: `sms-test-${suffix}`
  });
}

before(async () => {
  mongod = await MongoMemoryServer.create({ binary: { version: "7.0.24" } });
  await mongoose.connect(mongod.getUri());
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test("SMS queues only once for a verified Indian number", async () => {
  const user = await User.create({
    fullName: "Verified Member",
    email: "verified-sms@test.local",
    phone: "+919700000001",
    phoneVerified: true,
    passwordHash: "unused"
  });
  const notification = await createNotification(user._id, "verified");

  assert.equal(await enqueueSmsForNotification(notification, config), true);
  assert.equal(await enqueueSmsForNotification(notification, config), true);
  assert.equal(await SmsDelivery.countDocuments({ notificationId: notification._id }), 1);
  assert.equal(await SmsDelivery.findOne({ notificationId: notification._id }).select("phone status").lean().then((row) => row.status), "QUEUED");
});

test("SMS is not queued for unverified recipients or when provider configuration is absent", async () => {
  const user = await User.create({
    fullName: "Unverified Member",
    email: "unverified-sms@test.local",
    phone: "+919700000002",
    passwordHash: "unused"
  });
  const notification = await createNotification(user._id, "unverified");
  assert.equal(await enqueueSmsForNotification(notification, config), false);
  assert.equal(await SmsDelivery.countDocuments(), 0);
  assert.equal(isSmsConfigured({ SMS_PROVIDER: "disabled" }), false);
});

test("SMS queue records successful provider delivery and includes notification identity and link", async () => {
  const delivery = await SmsDelivery.create({
    notificationId: new mongoose.Types.ObjectId(),
    recipientId: new mongoose.Types.ObjectId(),
    phone: "+919700000003",
    title: "Task assigned",
    message: "Prepare items",
    actionUrl: "/dashboard/my-tasks",
    nextAttemptAt: new Date(0)
  });
  let sentPayload;
  const fetchImpl = async (url, options) => {
    assert.equal(url, "https://control.msg91.com/api/v5/flow/");
    assert.equal(options.headers.authkey, config.MSG91_AUTH_KEY);
    sentPayload = JSON.parse(options.body);
    return { ok: true, json: async () => ({ request_id: "provider-request-1" }) };
  };

  assert.deepEqual(await processSmsQueueBatch({ config, fetchImpl, limit: 1 }), { processed: 1 });
  const sent = await SmsDelivery.findById(delivery._id);
  assert.equal(sent.status, "ACCEPTED");
  assert.equal(sent.providerMessageId, "provider-request-1");
  assert.equal(sentPayload.recipients[0].mobiles, "919700000003");
  assert.equal(sentPayload.recipients[0].var1, "PujaConnect - Task assigned");
  assert.equal(sentPayload.recipients[0].var3, "https://puja-connect-two.vercel.app/dashboard/my-tasks");
});

test("SMS provider failures retry a bounded number of times without affecting notification storage", async () => {
  const delivery = await SmsDelivery.create({
    notificationId: new mongoose.Types.ObjectId(),
    recipientId: new mongoose.Types.ObjectId(),
    phone: "+919700000004",
    title: "Task assigned",
    message: "Prepare items",
    actionUrl: "/dashboard/my-tasks",
    nextAttemptAt: new Date(0)
  });
  const fetchImpl = async () => ({ ok: false, status: 503 });

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await processSmsQueueBatch({ config, fetchImpl, limit: 1 });
    const updated = await SmsDelivery.findById(delivery._id);
    assert.equal(updated.attempts, attempt);
    if (attempt < 3) {
      assert.equal(updated.status, "QUEUED");
      updated.nextAttemptAt = new Date(0);
      await updated.save();
    } else {
      assert.equal(updated.status, "FAILED");
    }
  }
});
