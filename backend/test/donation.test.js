import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import supertest from "supertest";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";

let mongod;
let request;
let app;
let adminToken;
let treasurerToken;
let memberToken;
let secretaryToken;

const { User } = await import("../src/models/User.js");
const { Donation } = await import("../src/models/Donation.js");
const { CommitteeBankAccount } = await import("../src/models/CommitteeBankAccount.js");
const { UpiSettings } = await import("../src/models/UpiSettings.js");
const { AuditLog } = await import("../src/models/AuditLog.js");
const { Notification } = await import("../src/models/Notification.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");
const { emailDonationReceipt, ensureDonationReceiptPdf } = await import("../src/services/donationReceipt.service.js");
const { sendTransactionalEmail } = await import("../src/services/email.service.js");

const gmailConfig = {
  EMAIL_PROVIDER: "gmail-api",
  GOOGLE_OAUTH_CLIENT_ID: "test-client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret",
  GOOGLE_OAUTH_REFRESH_TOKEN: "test-refresh-token",
  EMAIL_FROM_ADDRESS: "sender@gmail.com"
};

async function createUser(role, suffix) {
  const user = await User.create({
    fullName: `${role} User`,
    email: `${role.toLowerCase()}${suffix}@test.local`,
    phone: `+9198${String(suffix).padStart(8, "0")}`,
    passwordHash: "unused",
    role,
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  return { user, token: createToken(user) };
}

function auth(token) {
  return { Authorization: `Bearer ${token}`, Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" };
}

function gmailEmailSender(fetchImpl) {
  return (message) => sendTransactionalEmail({
    ...message,
    config: gmailConfig,
    oauthClientFactory: () => ({
      setCredentials() {},
      async getAccessToken() { return { token: "mock-access-token" }; }
    }),
    fetchImpl
  });
}

function extractAttachment(mimeMessage, filename) {
  const escapedFilename = filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = mimeMessage.match(new RegExp(
    `Content-Disposition: attachment; filename="${escapedFilename}"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`
  ));
  assert.ok(match, `Expected ${filename} PDF attachment`);
  return Buffer.from(match[1].replace(/\r\n/g, ""), "base64");
}

async function createVerifiedUpiDonation(reference) {
  return Donation.create({
    donationNumber: "DON-2027-8001",
    receiptNumber: "BPC-2027-8001",
    donorName: "Receipt Test Donor",
    donorEmail: "receipt@test.local",
    amountPaise: 123450,
    paymentMethod: "UPI",
    transactionReference: reference,
    paymentStatus: "VERIFIED",
    verificationStatus: "VERIFIED",
    verifiedAt: new Date("2027-02-11T13:00:00.000Z"),
    donationDate: new Date("2027-02-10T12:00:00.000Z"),
    purpose: "GENERAL",
    receiptEmailStatus: "PENDING"
  });
}

before(async () => {
  mongod = await MongoMemoryReplSet.create({
    binary: { version: "7.0.24" },
    replSet: { count: 1 },
    instance: { launchTimeout: 60_000 }
  });
  await mongoose.connect(mongod.getUri());
  app = (await import("../src/server.js")).app;
  request = supertest(app);

  const admin = await createUser("ADMIN", 1);
  const treasurer = await createUser("TREASURER", 2);
  const member = await createUser("MEMBER", 3);
  const secretary = await createUser("SECRETARY", 4);
  adminToken = admin.token;
  treasurerToken = treasurer.token;
  memberToken = member.token;
  secretaryToken = secretary.token;
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  await Promise.all([Donation.syncIndexes(), CommitteeBankAccount.syncIndexes(), UpiSettings.syncIndexes()]);
  const admin = await createUser("ADMIN", 1);
  const treasurer = await createUser("TREASURER", 2);
  const member = await createUser("MEMBER", 3);
  const secretary = await createUser("SECRETARY", 4);
  adminToken = admin.token;
  treasurerToken = treasurer.token;
  memberToken = member.token;
  secretaryToken = secretary.token;
});

after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test("ADMIN and TREASURER can create pending donations; invalid amounts are rejected", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Test Donor", amountPaise: 50000, paymentMethod: "CASH", donationDate: "2027-02-10", purpose: "SARASWATI_PUJA_2027" });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.donation.paymentStatus, "PENDING");
  assert.match(created.body.data.donation.donationNumber, /^DON-2027-\d{4}$/);
  assert.match(created.body.data.donation.receiptNumber, /^BPC-2027-\d{4}$/);

  const invalid = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({ donorName: "Invalid Donor", amountPaise: 10.5, paymentMethod: "CASH", donationDate: "2027-02-10" });
  assert.equal(invalid.status, 400);
});

test("simplified UPI and BANK_TRANSFER donations do not require transaction references", async () => {
  for (const method of ["UPI", "BANK_TRANSFER"]) {
    const response = await request.post("/api/v1/donations")
      .set(auth(treasurerToken))
      .send({ donorName: "Digital Donor", amountPaise: 10000, paymentMethod: method, donationDate: "2027-02-10" });
    assert.equal(response.status, 201);
    assert.equal(response.body.data.donation.transactionReference, null);
  }
});

test("new ONLINE donations are rejected while legacy ONLINE records remain readable", async () => {
  const legacy = await Donation.create({
    donationNumber: "DON-2027-9001",
    receiptNumber: "BPC-2027-9001",
    donorName: "Legacy Online Donor",
    amountPaise: 10000,
    paymentMethod: "ONLINE",
    paymentStatus: "PENDING",
    donationDate: new Date("2027-02-10")
  });
  const legacyList = await request.get("/api/v1/donations?paymentMethod=ONLINE").set(auth(adminToken));
  assert.equal(legacyList.status, 200);
  assert.ok(legacyList.body.data.donations.some((item) => item.id === legacy._id.toString()));

  const unsupported = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Unsupported Donor", amountPaise: 10000, paymentMethod: "ONLINE", donationDate: "2027-02-10" });
  assert.equal(unsupported.status, 400);
});

test("ADMIN and TREASURER can verify, reject, and prevent duplicate verification", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({ donorName: "Cash Donor", amountPaise: 25000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const id = created.body.data.donation.id;

  const verified = await request.patch(`/api/v1/donations/${id}/verify`).set(auth(treasurerToken)).send({ cashReceivedConfirmed: true });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.data.donation.paymentStatus, "VERIFIED");
  const duplicate = await request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({});
  assert.equal(duplicate.status, 409);

  const second = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Rejected Donor", amountPaise: 10000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const rejected = await request.patch(`/api/v1/donations/${second.body.data.donation.id}/reject`)
    .set(auth(adminToken)).send({ reason: "Payment not received" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.data.donation.paymentStatus, "REJECTED");
});

test("donation submission notifies financial users and decisions notify the linked donor", async () => {
  const donor = await User.findOne({ role: "MEMBER" });
  const created = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({
      donorName: "Linked Donor",
      donorUserId: donor._id.toString(),
      amountPaise: 25000,
      paymentMethod: "CASH",
      donationDate: "2027-02-10"
    });
  assert.equal(created.status, 201);
  const donationId = created.body.data.donation.id;
  assert.equal(await Notification.countDocuments({ relatedEntityId: donationId, type: "DONATION_SUBMITTED" }), 1);
  assert.equal(await Notification.countDocuments({ relatedEntityId: donationId, recipient: donor._id, type: "DONATION_SUBMITTED" }), 0);

  const verified = await request.patch(`/api/v1/donations/${donationId}/verify`).set(auth(adminToken)).send({ cashReceivedConfirmed: true });
  assert.equal(verified.status, 200);
  const donorNotice = await Notification.findOne({ relatedEntityId: donationId, recipient: donor._id, type: "DONATION_VERIFIED" });
  assert.ok(donorNotice);
  assert.equal(donorNotice.actionUrl, "/dashboard/notifications");
});

test("SECRETARY can view donations but cannot create, edit or verify", async () => {
  const list = await request.get("/api/v1/donations").set(auth(secretaryToken));
  assert.equal(list.status, 200);
  const created = await request.post("/api/v1/donations").set(auth(secretaryToken)).send({
    donorName: "Secretary Donation", amountPaise: 25000, paymentMethod: "CASH", donationDate: "2027-02-10"
  });
  assert.equal(created.status, 403);
  const testId = "507f1f77bcf86cd799439011";
  const updated = await request.patch(`/api/v1/donations/${testId}`)
    .set(auth(secretaryToken)).send({ donorName: "Changed" });
  assert.equal(updated.status, 403);
  const verified = await request.patch(`/api/v1/donations/${testId}/verify`)
    .set(auth(secretaryToken)).send({});
  assert.equal(verified.status, 403);
  const deletedBySecretary = await request.delete(`/api/v1/donations/${testId}`)
    .set(auth(secretaryToken));
  assert.equal(deletedBySecretary.status, 403);
  const member = await request.get("/api/v1/donations").set(auth(memberToken));
  assert.equal(member.status, 403);
  const memberVerified = await request.patch(`/api/v1/donations/${testId}/verify`)
    .set(auth(memberToken)).send({ cashReceivedConfirmed: true });
  assert.equal(memberVerified.status, 403);
  const memberRejected = await request.patch(`/api/v1/donations/${testId}/reject`)
    .set(auth(memberToken)).send({ reason: "Not authorized" });
  assert.equal(memberRejected.status, 403);
});

test("refund excludes donation from stats and requires verified status", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Refund Donor", amountPaise: 70000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const id = created.body.data.donation.id;
  await request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({ cashReceivedConfirmed: true });
  const refunded = await request.patch(`/api/v1/donations/${id}`)
    .set(auth(adminToken)).send({ paymentStatus: "REFUNDED", refundReason: "Duplicate payment" });
  assert.equal(refunded.status, 200);

  const stats = await request.get("/api/v1/donations/stats").set(auth(adminToken));
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.totalVerifiedDonationsPaise, 0);
});

test("verified amount correction preserves audit history", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Correction Donor", amountPaise: 40000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const id = created.body.data.donation.id;
  await request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({ cashReceivedConfirmed: true });
  const corrected = await request.patch(`/api/v1/donations/${id}`)
    .set(auth(adminToken)).send({ amountPaise: 45000, correctionReason: "Amount confirmed from ledger" });
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.data.donation.amountPaise, 45000);
  const history = await request.get(`/api/v1/donations/${id}/history`).set(auth(adminToken));
  assert.equal(history.status, 200);
  assert.ok(history.body.data.history.some((item) => item.action === "FINANCIAL_CORRECTION"));
});

test("search, filters, pagination, and duplicate transaction reference work", async () => {
  for (let index = 0; index < 3; index += 1) {
    const response = await request.post("/api/v1/donations")
      .set(auth(adminToken))
      .send({
        donorName: `Search Donor ${index}`,
        amountPaise: 10000 + index,
        paymentMethod: "UPI",
        transactionReference: `TXN-${index}`,
        donationDate: "2027-02-10"
      });
    assert.equal(response.status, 201);
  }
  const duplicate = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Duplicate Donor", amountPaise: 10000, paymentMethod: "UPI", transactionReference: "TXN-1", donationDate: "2027-02-10" });
  assert.equal(duplicate.status, 409);

  const search = await request.get("/api/v1/donations?search=Search&page=1&limit=2&paymentMethod=UPI")
    .set(auth(adminToken));
  assert.equal(search.status, 200);
  assert.equal(search.body.data.donations.length, 2);
  assert.equal(search.body.data.pagination.total, 3);
});

test("concurrent donation creation allocates unique identifiers", async () => {
  const responses = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    request.post("/api/v1/donations")
      .set(auth(adminToken))
      .send({ donorName: `Concurrent Donor ${index}`, amountPaise: 10000, paymentMethod: "CASH", donationDate: "2027-02-10" })
  ));
  assert.equal(responses.filter((response) => response.status === 201).length, 6);
  const numbers = new Set(responses.map((response) => response.body.data.donation.donationNumber));
  const receipts = new Set(responses.map((response) => response.body.data.donation.receiptNumber));
  assert.equal(numbers.size, 6);
  assert.equal(receipts.size, 6);
});

test("public UPI submissions create pending donations and reject duplicates", async () => {
  const headers = { Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" };
  const submitted = await request.post("/api/v1/donations/public/upi")
    .set(headers)
    .send({
      donorName: "Public UPI Donor",
      donorPhone: "9876543210",
      amountPaise: 50000,
      transactionReference: "UPI_PHASE14_001",
      purpose: "SARASWATI_PUJA_2027"
    });
  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.data.donation.paymentStatus, "PENDING");
  assert.equal(submitted.body.data.donation.paymentMethod, "UPI");

  const duplicate = await request.post("/api/v1/donations/public/upi")
    .set(headers)
    .send({
      donorName: "Duplicate UPI Donor",
      amountPaise: 10000,
      transactionReference: "UPI_PHASE14_001",
      purpose: "GENERAL"
    });
  assert.equal(duplicate.status, 409);

  const withoutReference = await request.post("/api/v1/donations/public/upi")
    .set(headers)
    .send({
      donorName: "UPI Donor Without Reference",
      amountPaise: 10000
    });
  assert.equal(withoutReference.status, 201);
  assert.equal(withoutReference.body.data.donation.transactionReference, null);
});

test("authenticated public submissions cannot link by email alone or impersonate another account", async () => {
  const member = await User.findOne({ role: "MEMBER" });
  const headers = auth(memberToken);

  const matching = await request.post("/api/v1/donations/public/upi")
    .set(headers)
    .send({
      donorName: "Matching Member",
      donorEmail: member.email,
      amountPaise: 12000,
      transactionReference: "MATCHED_MEMBER_1"
    });
  assert.equal(matching.status, 201);
  const matchingDonation = await Donation.findById(matching.body.data.donation.id);
  assert.equal(matchingDonation.donorUserId.toString(), member._id.toString());

  const mismatched = await request.post("/api/v1/donations/public/upi")
    .set(headers)
    .send({
      donorName: "Mismatched Member",
      donorEmail: "another@test.local",
      amountPaise: 13000,
      transactionReference: "MISMATCHED_MEMBER_1"
    });
  assert.equal(mismatched.status, 403);

  const unlinked = await request.post("/api/v1/donations/public/upi")
    .set({ Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" })
    .send({
      donorName: "Unauthenticated Donor",
      donorEmail: member.email,
      amountPaise: 14000,
      transactionReference: "UNAUTHENTICATED_1"
    });
  assert.equal(unlinked.status, 201);
  const unlinkedDonation = await Donation.findById(unlinked.body.data.donation.id);
  assert.equal(unlinkedDonation.donorUserId, null);
});

test("invalid public UPI amount and public verification are rejected", async () => {
  const headers = { Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" };
  const invalid = await request.post("/api/v1/donations/public/upi")
    .set(headers)
    .send({
      donorName: "Invalid UPI Donor",
      amountPaise: 10,
      transactionReference: "UPI_PHASE14_INVALID",
      purpose: "GENERAL"
    });
  assert.equal(invalid.status, 400);

  const verify = await request.patch("/api/v1/donations/507f1f77bcf86cd799439011/verify")
    .set(headers)
    .send({});
  assert.equal(verify.status, 401);
});

test("Admin bank-account activation is transactional and public submissions snapshot displayed details", async () => {
  const first = await request.post("/api/v1/donations/bank-accounts")
    .set(auth(adminToken))
    .send({
      accountHolderName: "Committee Account",
      bankName: "Example Bank",
      accountNumber: "123456789012",
      ifscCode: "EXAM0001234",
      branchName: "Main"
    });
  assert.equal(first.status, 201);
  assert.equal(first.body.data.bankAccount.isActive, false);
  await request.post(`/api/v1/donations/bank-accounts/${first.body.data.bankAccount.id}/activate`)
    .set(auth(adminToken)).send({});

  const second = await request.post("/api/v1/donations/bank-accounts")
    .set(auth(adminToken))
    .send({
      accountHolderName: "Committee Account",
      bankName: "Example Bank",
      accountNumber: "987654321012",
      ifscCode: "EXAM0005678"
    });
  await request.post(`/api/v1/donations/bank-accounts/${second.body.data.bankAccount.id}/activate`)
    .set(auth(adminToken)).send({});
  const accounts = (await request.get("/api/v1/donations/bank-accounts").set(auth(adminToken))).body.data.bankAccounts;
  assert.equal(accounts.filter((account) => account.isActive).length, 1);
  assert.equal(accounts.find((account) => account.id === first.body.data.bankAccount.id).isActive, false);

  const active = (await request.get("/api/v1/donations/public/bank-account")).body.data.bankAccount;
  assert.equal(active.id, second.body.data.bankAccount.id);
  const missingReference = await request.post("/api/v1/donations/public")
    .set({ Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" })
    .send({
      paymentMethod: "BANK_TRANSFER",
      bankAccountId: active.id,
      bankAccountUpdatedAt: active.updatedAt,
      donorName: "Bank Donor Without Reference",
      amountPaise: 50000
    });
  assert.equal(missingReference.status, 400);
  const submitted = await request.post("/api/v1/donations/public")
    .set({ Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" })
    .send({
      paymentMethod: "BANK_TRANSFER",
      bankAccountId: active.id,
      bankAccountUpdatedAt: active.updatedAt,
      donorName: "Bank Donor",
      amountPaise: 50000,
      transactionReference: "BANK_TEST_0001",
      purpose: "GENERAL"
    });
  assert.equal(submitted.status, 201);
  const saved = await Donation.findById(submitted.body.data.donation.id);
  assert.equal(saved.paymentStatus, "PENDING");
  assert.equal(saved.bankAccountSnapshot.accountNumber, "987654321012");
  assert.equal(saved.bankAccountSnapshot.ifscCode, "EXAM0005678");

  const stale = await request.post("/api/v1/donations/public")
    .set({ Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" })
    .send({
      paymentMethod: "BANK_TRANSFER",
      bankAccountId: active.id,
      bankAccountUpdatedAt: "2020-01-01T00:00:00.000Z",
      donorName: "Stale Bank Donor",
      amountPaise: 10000,
      transactionReference: "BANK_TEST_0002"
    });
  assert.equal(stale.status, 409);
  assert.equal((await request.get("/api/v1/donations/bank-accounts").set(auth(treasurerToken))).status, 403);
});

test("concurrent bank account activation leaves at most one active account", async () => {
  const accountBody = {
    accountHolderName: "Committee Account",
    bankName: "Example Bank",
    accountNumber: "123456789012",
    ifscCode: "EXAM0001234"
  };
  const created = await Promise.all([
    request.post("/api/v1/donations/bank-accounts").set(auth(adminToken)).send(accountBody),
    request.post("/api/v1/donations/bank-accounts").set(auth(adminToken)).send({
      ...accountBody,
      accountNumber: "987654321012",
      ifscCode: "EXAM0005678"
    })
  ]);
  const activation = await Promise.all(created.map((response) =>
    request.post(`/api/v1/donations/bank-accounts/${response.body.data.bankAccount.id}/activate`)
      .set(auth(adminToken)).send({})
  ));
  assert.ok(activation.every((response) => [200, 409].includes(response.status)));
  assert.equal(await CommitteeBankAccount.countDocuments({ isActive: true }), 1);
});

test("Admin can create, update, activate, and deactivate public UPI settings", async () => {
  const unavailable = await request.get("/api/v1/donations/public/upi-settings");
  assert.equal(unavailable.status, 200);
  assert.equal(unavailable.body.data.upiSettings, null);

  const created = await request.post("/api/v1/donations/upi-settings")
    .set(auth(adminToken))
    .send({ upiId: "committee@upi", payeeName: "Puja Committee" });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.upiSettings.isActive, false);

  const invalid = await request.post("/api/v1/donations/upi-settings")
    .set(auth(adminToken))
    .send({ upiId: "not-an-upi-id", payeeName: "Puja Committee" });
  assert.equal(invalid.status, 400);

  const id = created.body.data.upiSettings.id;
  const updated = await request.patch(`/api/v1/donations/upi-settings/${id}`)
    .set(auth(adminToken))
    .send({ upiId: "newcommittee@bank", payeeName: "Updated Puja Committee" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.upiSettings.upiId, "newcommittee@bank");
  assert.equal((await request.get("/api/v1/donations/public/upi-settings")).body.data.upiSettings, null);

  const activated = await request.post(`/api/v1/donations/upi-settings/${id}/activate`)
    .set(auth(adminToken)).send({});
  assert.equal(activated.status, 200);
  const publicSettings = (await request.get("/api/v1/donations/public/upi-settings")).body.data.upiSettings;
  assert.equal(publicSettings.id, id);
  assert.equal(publicSettings.upiId, "newcommittee@bank");
  assert.equal(publicSettings.payeeName, "Updated Puja Committee");

  const deactivated = await request.post(`/api/v1/donations/upi-settings/${id}/deactivate`)
    .set(auth(adminToken)).send({});
  assert.equal(deactivated.status, 200);
  assert.equal((await request.get("/api/v1/donations/public/upi-settings")).body.data.upiSettings, null);
});

test("only Admin can access UPI settings management endpoints", async () => {
  const created = await request.post("/api/v1/donations/upi-settings")
    .set(auth(adminToken))
    .send({ upiId: "committee@upi", payeeName: "Puja Committee" });
  const id = created.body.data.upiSettings.id;
  const endpoints = [
    () => request.get("/api/v1/donations/upi-settings"),
    () => request.post("/api/v1/donations/upi-settings").send({ upiId: "another@upi", payeeName: "Other Committee" }),
    () => request.patch(`/api/v1/donations/upi-settings/${id}`).send({ payeeName: "Changed Committee" }),
    () => request.post(`/api/v1/donations/upi-settings/${id}/activate`).send({}),
    () => request.post(`/api/v1/donations/upi-settings/${id}/deactivate`).send({})
  ];
  assert.equal((await request.get("/api/v1/donations/upi-settings")).status, 401);
  for (const token of [treasurerToken, secretaryToken, memberToken]) {
    for (const endpoint of endpoints) {
      assert.equal((await endpoint().set(auth(token))).status, 403);
    }
  }
});

test("concurrent UPI setting activation leaves exactly one active configuration", async () => {
  const settings = await Promise.all([
    request.post("/api/v1/donations/upi-settings").set(auth(adminToken))
      .send({ upiId: "first@upi", payeeName: "First Committee" }),
    request.post("/api/v1/donations/upi-settings").set(auth(adminToken))
      .send({ upiId: "second@upi", payeeName: "Second Committee" })
  ]);
  const activation = await Promise.all(settings.map((response) =>
    request.post(`/api/v1/donations/upi-settings/${response.body.data.upiSettings.id}/activate`)
      .set(auth(adminToken)).send({})
  ));
  assert.ok(activation.every((response) => [200, 409].includes(response.status)));
  assert.equal(await UpiSettings.countDocuments({ isActive: true }), 1);
  const publicSettings = (await request.get("/api/v1/donations/public/upi-settings")).body.data.upiSettings;
  assert.ok(settings.some((response) => response.body.data.upiSettings.id === publicSettings.id));
});

test("cash is verified only with staff receipt confirmation and PDF is issued only after verification", async () => {
  const pending = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({ donorName: "Pending Cash", amountPaise: 10000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  assert.equal(pending.body.data.donation.paymentStatus, "PENDING");
  const notConfirmed = await request.patch(`/api/v1/donations/${pending.body.data.donation.id}/verify`)
    .set(auth(treasurerToken)).send({});
  assert.equal(notConfirmed.status, 409);
  assert.equal((await Donation.findById(pending.body.data.donation.id)).paymentStatus, "PENDING");
  const unavailable = await request.get(`/api/v1/donations/${pending.body.data.donation.id}/receipt.pdf`).set(auth(adminToken));
  assert.equal(unavailable.status, 409);

  const received = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({
      donorName: "Received Cash",
      amountPaise: 25000,
      paymentMethod: "CASH",
      donationDate: "2027-02-10",
      cashReceivedConfirmed: true
    });
  assert.equal(received.status, 201);
  assert.equal(received.body.data.donation.paymentStatus, "VERIFIED");
  assert.equal(received.body.data.donation.receiptEmailStatus, "NOT_APPLICABLE");
  const pdf = await request.get(`/api/v1/donations/${received.body.data.donation.id}/receipt.pdf`).set(auth(adminToken));
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers["content-type"], /application\/pdf/);
  assert.equal(pdf.body.subarray(0, 8).toString(), "%PDF-1.4");
});

test("concurrent verification confirms a pending donation exactly once", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({ donorName: "Concurrent Verification", amountPaise: 15000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const id = created.body.data.donation.id;
  const results = await Promise.all([
    request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({ cashReceivedConfirmed: true }),
    request.patch(`/api/v1/donations/${id}/verify`).set(auth(treasurerToken)).send({ cashReceivedConfirmed: true })
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(await AuditLog.countDocuments({ action: "DONATION_VERIFIED", "details.donationId": id }), 1);
});

test("members can see only their own donations and download verified receipts", async () => {
  const donor = await User.findOne({ role: "MEMBER" });
  const headers = { Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" };
  const donation = await request.post("/api/v1/donations/public")
    .set({ ...headers, ...auth(memberToken) })
    .send({
      paymentMethod: "UPI",
      donorName: "Member Donor",
      donorEmail: donor.email,
      amountPaise: 20000,
      transactionReference: "MEMBER_DONATION_1"
    });
  const other = await request.post("/api/v1/donations/public")
    .set(headers)
    .send({
      paymentMethod: "UPI",
      donorName: "Another Donor",
      donorEmail: donor.email,
      amountPaise: 30000,
      transactionReference: "MEMBER_DONATION_2"
    });
  const donationId = donation.body.data.donation.id;
  await request.patch(`/api/v1/donations/${donationId}/verify`).set(auth(adminToken)).send({});

  const own = await request.get("/api/v1/donations/mine").set(auth(memberToken));
  assert.deepEqual(own.body.data.donations.map((item) => item.id), [donationId]);
  const pdf = await request.get(`/api/v1/donations/${donationId}/receipt.pdf`).set(auth(memberToken));
  assert.equal(pdf.status, 200);
  const forbidden = await request.get(`/api/v1/donations/${other.body.data.donation.id}/receipt.pdf`).set(auth(memberToken));
  assert.equal(forbidden.status, 403);
});

test("receipt email failure does not roll back verified payment and can be retried", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({
      donorName: "Email Failure Donor",
      donorEmail: "receipt@test.local",
      amountPaise: 40000,
      paymentMethod: "UPI",
      transactionReference: "EMAIL_FAILURE_001",
      donationDate: "2027-02-10"
    });
  const id = created.body.data.donation.id;
  const verified = await request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({});
  assert.equal(verified.status, 200);
  assert.equal(verified.body.data.donation.paymentStatus, "VERIFIED");
  assert.equal(verified.body.data.donation.receiptEmailStatus, "FAILED");
  assert.ok((await Donation.findById(id).select("+receiptPdf")).receiptPdf.length > 0);

  const retry = await request.post(`/api/v1/donations/${id}/receipt/retry`).set(auth(adminToken)).send({});
  assert.equal(retry.status, 503);
  assert.equal((await Donation.findById(id)).paymentStatus, "VERIFIED");
});

test("verified UPI receipt is generated once and delivered as a complete Gmail API PDF attachment", async () => {
  const donation = await createVerifiedUpiDonation("UPI_RECEIPT_1001");
  const pdf = await ensureDonationReceiptPdf(donation);
  const saved = await Donation.findById(donation._id).select("+receiptPdf");
  let rawMessage;
  let gmailCalls = 0;
  const status = await emailDonationReceipt(saved, pdf, {
    sendEmail: gmailEmailSender(async (url, options) => {
      assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
      gmailCalls += 1;
      rawMessage = Buffer.from(JSON.parse(options.body).raw, "base64url").toString("utf8");
      return { ok: true, async json() { return { id: "receipt-message-id" }; } };
    })
  });

  assert.equal(status, "SENT");
  assert.equal(gmailCalls, 1);
  const attachment = extractAttachment(rawMessage, "BPC-2027-8001.pdf");
  assert.deepEqual(attachment, Buffer.from(pdf));
  const pdfText = attachment.toString("latin1");
  assert.match(pdfText, /Receipt number: BPC-2027-8001/);
  assert.match(pdfText, /Donor: Receipt Test Donor/);
  assert.match(pdfText, /Amount: INR 1234\.50/);
  assert.match(pdfText, /Payment method: UPI/);
  assert.match(pdfText, /UTR\/reference: UPI_RECEIPT_1001/);
  assert.match(pdfText, /Donation date: 2027-02-10/);
  assert.match(pdfText, /Verification date: 2027-02-11/);
  assert.match(pdfText, new RegExp(`Receipt issue date: ${saved.receiptIssuedAt.toISOString().slice(0, 10)}`));

  const repeatedPdf = await ensureDonationReceiptPdf(saved);
  assert.deepEqual(Buffer.from(repeatedPdf), Buffer.from(pdf));
  assert.equal(saved.receiptNumber, "BPC-2027-8001");
  assert.equal((await Donation.findById(donation._id)).receiptEmailStatus, "SENT");
});

test("concurrent receipt email requests send once and do not reclaim a recent SENDING claim", async () => {
  const donation = await createVerifiedUpiDonation("UPI_RECEIPT_1002");
  const pdf = await ensureDonationReceiptPdf(donation);
  await Donation.updateOne(
    { _id: donation._id },
    { $set: { receiptEmailStatus: "SENDING", receiptEmailClaimedAt: new Date(Date.now() - 5 * 60 * 1000) } }
  );
  let sends = 0;
  const recentStatus = await emailDonationReceipt(donation, pdf, {
    allowStaleSendingRetry: true,
    sendEmail: async () => { sends += 1; }
  });
  assert.equal(recentStatus, "SENDING");
  assert.equal(sends, 0);

  await Donation.updateOne({ _id: donation._id }, { $set: { receiptEmailStatus: "PENDING" } });
  let releaseSend;
  let signalStarted;
  const sendGate = new Promise((resolve) => { releaseSend = resolve; });
  const started = new Promise((resolve) => { signalStarted = resolve; });
  const first = emailDonationReceipt(donation, pdf, {
    sendEmail: async () => {
      sends += 1;
      signalStarted();
      await sendGate;
    }
  });
  await started;
  const concurrent = await emailDonationReceipt(donation, pdf, {
    sendEmail: async () => { sends += 1; }
  });
  assert.equal(concurrent, "SENDING");
  releaseSend();
  assert.equal(await first, "SENT");
  assert.equal(sends, 1);
});

test("failed receipt email can retry through Gmail without changing the existing receipt", async () => {
  const donation = await createVerifiedUpiDonation("UPI_RECEIPT_1003");
  const originalPdf = await ensureDonationReceiptPdf(donation);
  const originalReceiptNumber = donation.receiptNumber;
  const originalReceiptIssuedAt = donation.receiptIssuedAt;
  const failed = await emailDonationReceipt(donation, originalPdf, {
    sendEmail: async () => {
      throw Object.assign(new Error("Gmail unavailable"), { code: "GMAIL_API_HTTP_503" });
    }
  });
  assert.equal(failed, "FAILED");
  assert.equal((await Donation.findById(donation._id)).paymentStatus, "VERIFIED");

  let retryAttachment;
  const retry = await emailDonationReceipt(
    await Donation.findById(donation._id).select("+receiptPdf"),
    originalPdf,
    {
      sendEmail: gmailEmailSender(async (_url, options) => {
        const rawMessage = Buffer.from(JSON.parse(options.body).raw, "base64url").toString("utf8");
        retryAttachment = extractAttachment(rawMessage, `${originalReceiptNumber}.pdf`);
        return { ok: true, async json() { return { id: "retried-receipt-message-id" }; } };
      })
    }
  );

  const saved = await Donation.findById(donation._id).select("+receiptPdf");
  assert.equal(retry, "SENT");
  assert.equal(saved.paymentStatus, "VERIFIED");
  assert.equal(saved.receiptNumber, originalReceiptNumber);
  assert.equal(saved.receiptIssuedAt.toISOString(), originalReceiptIssuedAt.toISOString());
  assert.deepEqual(Buffer.from(saved.receiptPdf), Buffer.from(originalPdf));
  assert.deepEqual(retryAttachment, Buffer.from(originalPdf));
});

test("cash receipt generation never invokes the email sender", async () => {
  const cash = await Donation.create({
    donationNumber: "DON-2027-8001",
    receiptNumber: "BPC-2027-8001",
    donorName: "Cash Receipt Donor",
    donorEmail: "cash-receipt@test.local",
    amountPaise: 10000,
    paymentMethod: "CASH",
    paymentStatus: "VERIFIED",
    verificationStatus: "VERIFIED",
    verifiedAt: new Date("2027-02-11T13:00:00.000Z"),
    donationDate: new Date("2027-02-10T12:00:00.000Z"),
    purpose: "GENERAL"
  });
  const pdf = await ensureDonationReceiptPdf(cash);
  let sends = 0;
  assert.equal(await emailDonationReceipt(cash, pdf, { sendEmail: async () => { sends += 1; } }), "NOT_APPLICABLE");
  assert.equal(sends, 0);
  assert.equal((await Donation.findById(cash._id)).receiptEmailStatus, "NOT_APPLICABLE");
});
