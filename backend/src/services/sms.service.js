import { env } from "../config/env.js";
import { SmsDelivery } from "../models/SmsDelivery.js";
import { User } from "../models/User.js";
import { normalizeIndianMobile } from "../utils/phone.js";

const MAX_ATTEMPTS = 3;
const MAX_BATCH_SIZE = 20;
const RETRY_DELAY_MS = 30_000;
const LOCK_TIMEOUT_MS = 5 * 60_000;
const SMS_NOTIFICATION_TYPES = new Set([
  "ANNOUNCEMENT_PUBLISHED",
  "EVENT_PUBLISHED",
  "EVENT_CANCELLED",
  "TASK_ASSIGNED",
  "TASK_REASSIGNED",
  "GALLERY_UPLOAD_SUBMITTED",
  "GALLERY_UPLOAD_APPROVED",
  "GALLERY_UPLOAD_REJECTED",
  "DONATION_SUBMITTED",
  "DONATION_VERIFIED",
  "DONATION_REJECTED",
  "EXPENSE_CREATED",
  "EXPENSE_PAYMENT_RECORDED",
  "EXPENSE_FINANCIAL_CORRECTION",
  "EXPENSE_DELETED",
  "USER_ROLE_CHANGED",
  "USER_ACCOUNT_STATUS_CHANGED"
]);

export function isSmsConfigured(config = env) {
  return config.SMS_PROVIDER === "msg91" &&
    Boolean(config.MSG91_AUTH_KEY) &&
    Boolean(config.MSG91_NOTIFICATION_FLOW_ID);
}

export function isOtpSmsConfigured(config = env) {
  return config.SMS_PROVIDER === "msg91" &&
    Boolean(config.MSG91_AUTH_KEY) &&
    Boolean(config.MSG91_OTP_FLOW_ID);
}

function providerMobile(phone) {
  const normalized = normalizeIndianMobile(phone);
  if (!normalized) throw new Error("SMS delivery requires a valid Indian mobile number");
  return normalized.slice(1);
}

export async function enqueueSmsForNotification(notification, config = env) {
  if (!isSmsConfigured(config) || !SMS_NOTIFICATION_TYPES.has(notification.type)) return false;
  const recipientId = notification.recipientId || notification.recipient;
  const recipient = await User.findOne({ _id: recipientId, phoneVerified: true }).select("phone").lean();
  if (!recipient?.phone) return false;
  providerMobile(recipient.phone);

  await SmsDelivery.updateOne(
    { notificationId: notification._id },
    {
      $setOnInsert: {
        notificationId: notification._id,
        recipientId: recipient._id,
        phone: recipient.phone,
        title: notification.title,
        message: notification.message,
        actionUrl: notification.actionUrl,
        status: "QUEUED",
        attempts: 0,
        nextAttemptAt: new Date()
      }
    },
    { upsert: true }
  );
  return true;
}

export async function sendMsg91Template({ authKey, flowId, phone, title, message, actionUrl, websiteUrl, fetchImpl = fetch }) {
  if (!authKey || !flowId) throw new Error("MSG91 SMS is not configured");
  const mobiles = providerMobile(phone);
  const link = new URL(actionUrl, websiteUrl).toString();
  const response = await fetchImpl("https://control.msg91.com/api/v5/flow/", {
    method: "POST",
    headers: {
      authkey: authKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      template_id: flowId,
      recipients: [{
        mobiles,
        var1: `PujaConnect - ${title}`,
        var2: message,
        var3: link
      }]
    }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`MSG91 request failed with HTTP ${response.status}`);
  const result = await response.json();
  if (result?.type === "error" || result?.status === "error" || result?.status === "failure") {
    throw new Error("MSG91 rejected the transactional SMS request");
  }
  return typeof result?.request_id === "string" ? result.request_id : null;
}

export async function sendMsg91Otp({ authKey, flowId, phone, otp, fetchImpl = fetch }) {
  if (!authKey || !flowId) {
    const error = new Error("OTP SMS provider is not configured");
    error.statusCode = 503;
    throw error;
  }
  const response = await fetchImpl("https://control.msg91.com/api/v5/flow/", {
    method: "POST",
    headers: {
      authkey: authKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      template_id: flowId,
      recipients: [{ mobiles: providerMobile(phone), var1: otp }]
    }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) {
    const error = new Error(`MSG91 OTP request failed with HTTP ${response.status}`);
    error.statusCode = 503;
    throw error;
  }
  const result = await response.json();
  if (result?.type === "error" || result?.status === "error" || result?.status === "failure") {
    const error = new Error("MSG91 rejected the OTP request");
    error.statusCode = 503;
    throw error;
  }
  return typeof result?.request_id === "string" ? result.request_id : null;
}

async function deliverSms(delivery, config, fetchImpl) {
  if (!isSmsConfigured(config)) throw new Error("SMS provider is not configured");
  return sendMsg91Template({
    authKey: config.MSG91_AUTH_KEY,
    flowId: config.MSG91_NOTIFICATION_FLOW_ID,
    phone: delivery.phone,
    title: delivery.title,
    message: delivery.message,
    actionUrl: delivery.actionUrl,
    websiteUrl: config.PUBLIC_WEBSITE_URL,
    fetchImpl
  });
}

export async function processSmsQueueBatch({ config = env, fetchImpl = fetch, limit = MAX_BATCH_SIZE } = {}) {
  if (!isSmsConfigured(config)) return { processed: 0 };
  let processed = 0;
  const now = new Date();
  const staleLock = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  await SmsDelivery.updateMany(
    { status: "SENDING", lockedAt: { $lte: staleLock }, attempts: { $gte: MAX_ATTEMPTS } },
    { $set: { status: "FAILED", lockedAt: null, lastError: "Delivery attempt timed out" } }
  );

  for (let index = 0; index < Math.min(limit, MAX_BATCH_SIZE); index += 1) {
    const delivery = await SmsDelivery.findOneAndUpdate(
      {
        $or: [
          { status: "QUEUED", nextAttemptAt: { $lte: now } },
          { status: "SENDING", lockedAt: { $lte: staleLock }, attempts: { $lt: MAX_ATTEMPTS } }
        ]
      },
      { $set: { status: "SENDING", lockedAt: now }, $inc: { attempts: 1 } },
      { sort: { createdAt: 1 }, returnDocument: "after" }
    ).lean();
    if (!delivery) break;
    processed += 1;
    try {
      const providerMessageId = await deliverSms(delivery, config, fetchImpl);
      if (!providerMessageId) throw new Error("SMS provider did not confirm acceptance");
      await SmsDelivery.updateOne(
        { _id: delivery._id, status: "SENDING" },
        { $set: { status: "ACCEPTED", sentAt: new Date(), providerMessageId, lockedAt: null, lastError: null } }
      );
    } catch (error) {
      const retrying = delivery.attempts < MAX_ATTEMPTS;
      const delay = RETRY_DELAY_MS * (2 ** (delivery.attempts - 1));
      await SmsDelivery.updateOne(
        { _id: delivery._id, status: "SENDING" },
        {
          $set: {
            status: retrying ? "QUEUED" : "FAILED",
            nextAttemptAt: new Date(Date.now() + delay),
            lockedAt: null,
            lastError: String(error.message || "SMS delivery failed").slice(0, 300)
          }
        }
      );
      console.error("Transactional SMS delivery failed:", {
        deliveryId: delivery._id.toString(),
        attempt: delivery.attempts,
        retrying,
        error: String(error.message || "SMS delivery failed")
      });
    }
  }
  return { processed };
}

export function startSmsDeliveryWorker() {
  if (!isSmsConfigured()) return null;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await processSmsQueueBatch();
    } catch (error) {
      console.error("Transactional SMS queue processing failed:", error.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), 15_000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
