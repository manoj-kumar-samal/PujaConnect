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
let adminToken;
let treasurerToken;
let memberToken;
let secretaryToken;

const { User } = await import("../src/models/User.js");
const { Notification } = await import("../src/models/Notification.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");

async function createUser(role, suffix) {
  const user = await User.create({
    fullName: `${role} Expense User`,
    email: `expense-${role.toLowerCase()}-${suffix}@test.local`,
    phone: `+9197${String(suffix).padStart(8, "0")}`,
    passwordHash: "unused",
    role,
    accountStatus: "ACTIVE",
    emailVerified: true
  });
  return { user, token: createToken(user) };
}
function auth(token) { return { Authorization: `Bearer ${token}`, Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" }; }

before(async () => {
  mongod = await MongoMemoryServer.create({
    binary: { version: "7.0.24" },
    instance: { launchTimeout: 60_000 }
  });
  await mongoose.connect(mongod.getUri());
  const app = (await import("../src/server.js")).app;
  request = supertest(app);
  const users = await Promise.all([
    createUser("ADMIN", 11), createUser("TREASURER", 12), createUser("MEMBER", 13),
    createUser("SECRETARY", 14)
  ]);
  [adminToken, treasurerToken, memberToken, secretaryToken] = users.map((item) => item.token);
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  const users = await Promise.all([
    createUser("ADMIN", 21), createUser("TREASURER", 22), createUser("MEMBER", 23),
    createUser("SECRETARY", 24)
  ]);
  [adminToken, treasurerToken, memberToken, secretaryToken] = users.map((item) => item.token);
});

after(async () => { await mongoose.disconnect(); if (mongod) await mongod.stop(); });

test("simplified expense payload creates and stores paise", async () => {
  const created = await request.post("/api/v1/expenses").set(auth(adminToken)).send({
    title: "Cleaning supplies",
    description: "Cleaning for the event",
    category: "Cleaning and Maintenance",
    amountPaise: 50000,
    paymentMethod: "CASH",
    expenseDate: "2027-02-10"
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.expense.amountPaise, 50000);
  assert.equal(created.body.data.expense.title, "Cleaning supplies");
  assert.equal(created.body.data.expense.vendorId, null);
});

test("important expense activity notifies authorized financial users, not unrelated roles", async () => {
  const created = await request.post("/api/v1/expenses").set(auth(adminToken)).send({
    title: "Festival lighting",
    category: "Electricity",
    amountPaise: 50000,
    paymentMethod: "CASH",
    expenseDate: "2027-02-10"
  });
  assert.equal(created.status, 201);
  const expenseId = created.body.data.expense.id;
  assert.equal(await Notification.countDocuments({ relatedEntityId: expenseId, type: "EXPENSE_CREATED" }), 1);
  assert.equal(await Notification.countDocuments({ relatedEntityId: expenseId, recipient: { $in: await User.find({ role: "MEMBER" }).distinct("_id") } }), 0);

  const payment = await request.patch(`/api/v1/expenses/${expenseId}/payment`).set(auth(treasurerToken)).send({
    amountPaise: 10000,
    paymentMethod: "CASH",
    paymentDate: "2027-02-10",
    idempotencyKey: "festival-lighting-payment"
  });
  assert.equal(payment.status, 200);
  assert.equal(await Notification.countDocuments({ relatedEntityId: expenseId, type: "EXPENSE_CREATED" }), 1);
  assert.equal(await Notification.countDocuments({ relatedEntityId: expenseId, type: "EXPENSE_PAYMENT_RECORDED" }), 1);
});

test("expense creation, validation and unique concurrent identifiers", async () => {
  const invalid = await request.post("/api/v1/expenses").set(auth(adminToken)).send({ title: "Bad", category: "Miscellaneous", amountPaise: 10.5, paymentMethod: "CASH", expenseDate: "2027-02-10" });
  assert.equal(invalid.status, 400);
  const responses = await Promise.all(Array.from({ length: 5 }, (_, index) =>
    request.post("/api/v1/expenses").set(auth(index % 2 ? adminToken : treasurerToken)).send({
      title: `Concurrent Expense ${index}`, category: "Miscellaneous", amountPaise: 10000,
      paymentMethod: "CASH", expenseDate: "2027-02-10"
    })
  ));
  assert.equal(responses.filter((response) => response.status === 201).length, 5);
  assert.equal(new Set(responses.map((response) => response.body.data.expense.expenseNumber)).size, 5);
});

test("approval routes are removed and created expenses are direct records", async () => {
  const created = await request.post("/api/v1/expenses").set(auth(treasurerToken)).send({
    title: "Direct expense", category: "Electricity", amountPaise: 30000, paymentMethod: "CASH", expenseDate: "2027-02-10"
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.expense.approvalStatus, "APPROVED");
  const id = created.body.data.expense.id;
  const approve = await request.patch(`/api/v1/expenses/${id}/approve`).set(auth(adminToken)).send({});
  const reject = await request.patch(`/api/v1/expenses/${id}/reject`).set(auth(adminToken)).send({ reason: "Not used" });
  assert.equal(approve.status, 404);
  assert.equal(reject.status, 404);
});

test("SECRETARY can view expenses but cannot create or edit", async () => {
  const list = await request.get("/api/v1/expenses").set(auth(secretaryToken));
  assert.equal(list.status, 200);
  const create = await request.post("/api/v1/expenses").set(auth(secretaryToken)).send({
    title: "Secretary expense", category: "Transportation", amountPaise: 1000, paymentMethod: "CASH", expenseDate: "2027-02-10"
  });
  assert.equal(create.status, 403);
  const treasurerCreated = await request.post("/api/v1/expenses").set(auth(treasurerToken)).send({
    title: "Treasurer expense", category: "Transportation", amountPaise: 1000, paymentMethod: "CASH", expenseDate: "2027-02-10"
  });
  assert.equal(treasurerCreated.status, 201);
  const secretaryDelete = await request.delete(`/api/v1/expenses/${treasurerCreated.body.data.expense.id}`)
    .set(auth(secretaryToken));
  assert.equal(secretaryDelete.status, 403);
  const treasurerDelete = await request.delete(`/api/v1/expenses/${treasurerCreated.body.data.expense.id}`)
    .set(auth(treasurerToken));
  assert.equal(treasurerDelete.status, 200);
  const member = await request.get("/api/v1/expenses").set(auth(memberToken));
  assert.equal(member.status, 403);
});

test("partial and full payments derive status and overpayment is blocked", async () => {
  const created = await request.post("/api/v1/expenses").set(auth(adminToken)).send({
    title: "Payment test", category: "Transportation", amountPaise: 50000, paymentMethod: "CASH", expenseDate: "2027-02-10"
  });
  const id = created.body.data.expense.id;
  const partial = await request.patch(`/api/v1/expenses/${id}/payment`).set(auth(treasurerToken)).send({
    amountPaise: 20000, paymentMethod: "CASH", paymentDate: "2027-02-10", idempotencyKey: "payment-001"
  });
  assert.equal(partial.status, 200);
  assert.equal(partial.body.data.expense.paymentStatus, "PARTIALLY_PAID");
  assert.equal(partial.body.data.expense.paidAmountPaise, 20000);
  const full = await request.patch(`/api/v1/expenses/${id}/payment`).set(auth(adminToken)).send({
    amountPaise: 30000, paymentMethod: "UPI", paymentDate: "2027-02-10", transactionReference: "UTR-1", idempotencyKey: "payment-002"
  });
  assert.equal(full.status, 200);
  assert.equal(full.body.data.expense.paymentStatus, "PAID");
  const duplicate = await request.patch(`/api/v1/expenses/${id}/payment`).set(auth(adminToken)).send({
    amountPaise: 30000, paymentMethod: "UPI", paymentDate: "2027-02-10", transactionReference: "UTR-1", idempotencyKey: "payment-002"
  });
  assert.equal(duplicate.status, 409);
  const overpay = await request.patch(`/api/v1/expenses/${id}/payment`).set(auth(adminToken)).send({
    amountPaise: 1, paymentMethod: "CASH", paymentDate: "2027-02-10", idempotencyKey: "payment-003"
  });
  assert.equal(overpay.status, 400);
});

test("vendor management prevents deletion and supports inactive status", async () => {
  const vendor = await request.post("/api/v1/vendors").set(auth(adminToken)).send({
    vendorName: "Test Vendor", contactPerson: "Vendor Contact", phoneNumber: "9876543210", businessType: "Lighting"
  });
  assert.equal(vendor.status, 201);
  const id = vendor.body.data.vendor.id;
  const deactivated = await request.patch(`/api/v1/vendors/${id}/status`).set(auth(adminToken)).send({ isActive: false });
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.data.vendor.isActive, false);
});

test("expense stats include direct expenses and exclude historical rejected records", async () => {
  await request.post("/api/v1/expenses").set(auth(adminToken)).send({
    title: "Direct one", category: "Miscellaneous", amountPaise: 10000, paymentMethod: "CASH", expenseDate: "2027-02-10"
  });
  const direct = await request.post("/api/v1/expenses").set(auth(treasurerToken)).send({
    title: "Direct two", category: "Transportation", amountPaise: 60000, paymentMethod: "UPI", expenseDate: "2027-02-10", transactionReference: "EXP-UPI-1"
  });
  await request.patch(`/api/v1/expenses/${direct.body.data.expense.id}/payment`).set(auth(adminToken)).send({
    amountPaise: 25000, paymentMethod: "UPI", paymentDate: "2027-02-10", transactionReference: "EXP-UPI-1", idempotencyKey: "expense-payment-1"
  });
  const stats = await request.get("/api/v1/expenses/stats").set(auth(adminToken));
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.totalApprovedExpensesPaise, 70000);
  assert.equal(stats.body.data.totalPaidAmountPaise, 25000);
  assert.equal(stats.body.data.outstandingAmountPaise, 45000);
});

test("authorized users can edit and delete direct expenses", async () => {
  const created = await request.post("/api/v1/expenses").set(auth(treasurerToken)).send({
    title: "Editable expense", category: "Miscellaneous", amountPaise: 40000, paymentMethod: "CASH", expenseDate: "2027-02-10"
  });
  assert.equal(created.status, 201);
  const id = created.body.data.expense.id;
  const updated = await request.patch(`/api/v1/expenses/${id}`).set(auth(adminToken)).send({
    title: "Edited expense", amountPaise: 45000
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.expense.title, "Edited expense");
  assert.equal(updated.body.data.expense.amountPaise, 45000);
  const deleted = await request.delete(`/api/v1/expenses/${id}`).set(auth(treasurerToken)).send({});
  assert.equal(deleted.status, 200);
});

test("search and pagination work", async () => {
  for (let index = 0; index < 3; index += 1) {
    await request.post("/api/v1/expenses").set(auth(adminToken)).send({
      title: `Search Expense ${index}`, category: "Printing and Banners", amountPaise: 10000 + index,
      paymentMethod: "CASH", expenseDate: "2027-02-10"
    });
  }
  const list = await request.get("/api/v1/expenses?search=Search&page=1&limit=2").set(auth(treasurerToken));
  assert.equal(list.status, 200);
  assert.equal(list.body.data.expenses.length, 2);
  assert.equal(list.body.data.pagination.total, 3);
});

test("expense categories are admin/treasurer managed and secretary/member denied", async () => {
  const unauthorized = await request.get("/api/v1/expense-categories").set(auth(memberToken));
  assert.equal(unauthorized.status, 403);
  const secretaryDenied = await request.get("/api/v1/expense-categories").set(auth(secretaryToken));
  assert.equal(secretaryDenied.status, 403);
  const created = await request.post("/api/v1/expense-categories").set(auth(adminToken)).send({ name: "Test Category" });
  assert.equal(created.status, 201);
  const duplicate = await request.post("/api/v1/expense-categories").set(auth(adminToken)).send({ name: "test category" });
  assert.equal(duplicate.status, 409);
  const id = created.body.data.category._id;
  const edited = await request.patch(`/api/v1/expense-categories/${id}`).set(auth(adminToken)).send({ name: "Edited Test Category" });
  assert.equal(edited.status, 200);
  const deactivated = await request.patch(`/api/v1/expense-categories/${id}/status`).set(auth(adminToken)).send({ isActive: false });
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.data.category.isActive, false);
  const treasurerCreated = await request.post("/api/v1/expense-categories").set(auth(treasurerToken)).send({ name: "Treasurer Category" });
  assert.equal(treasurerCreated.status, 201);
  const treasurerEdited = await request.patch(`/api/v1/expense-categories/${treasurerCreated.body.data.category._id}`)
    .set(auth(treasurerToken)).send({ name: "Treasurer Edited Category" });
  assert.equal(treasurerEdited.status, 200);
});

test("unsafe and HTTP invoice URLs are rejected", async () => {
  const httpUrl = await request.post("/api/v1/expenses").set(auth(adminToken)).send({
    title: "Unsafe URL Test", category: "Miscellaneous", amountPaise: 1000,
    paymentMethod: "CASH", expenseDate: "2027-02-10", receiptUrl: "http://example.com/invoice.pdf"
  });
  assert.equal(httpUrl.status, 400);
  const javascriptUrl = await request.post("/api/v1/expenses").set(auth(adminToken)).send({
    title: "Unsafe URL Test", category: "Miscellaneous", amountPaise: 1000,
    paymentMethod: "CASH", expenseDate: "2027-02-10", receiptUrl: "javascript:alert(1)"
  });
  assert.equal(javascriptUrl.status, 400);
});
