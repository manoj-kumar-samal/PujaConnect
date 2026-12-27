import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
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
const { Notification } = await import("../src/models/Notification.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");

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

before(async () => {
  mongod = await MongoMemoryServer.create({
    binary: { version: "7.0.24" },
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

test("ADMIN and TREASURER can verify, reject, and prevent duplicate verification", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(treasurerToken))
    .send({ donorName: "Cash Donor", amountPaise: 25000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const id = created.body.data.donation.id;

  const verified = await request.patch(`/api/v1/donations/${id}/verify`).set(auth(treasurerToken)).send({});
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

  const verified = await request.patch(`/api/v1/donations/${donationId}/verify`).set(auth(adminToken)).send({});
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
});

test("refund excludes donation from stats and requires verified status", async () => {
  const created = await request.post("/api/v1/donations")
    .set(auth(adminToken))
    .send({ donorName: "Refund Donor", amountPaise: 70000, paymentMethod: "CASH", donationDate: "2027-02-10" });
  const id = created.body.data.donation.id;
  await request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({});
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
  await request.patch(`/api/v1/donations/${id}/verify`).set(auth(adminToken)).send({});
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
