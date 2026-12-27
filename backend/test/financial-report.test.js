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

let mongod, request, adminToken, treasurerToken, secretaryToken, memberToken;
const { User } = await import("../src/models/User.js");
const { Donation } = await import("../src/models/Donation.js");
const { Expense } = await import("../src/models/Expense.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");

async function createUser(role, suffix) {
  const user = await User.create({
    fullName: `${role} Report User`,
    email: `phase13-${role}-${suffix}@test.local`,
    phone: `+9177${String(suffix).padStart(8, "0")}`,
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
  const app = (await import("../src/server.js")).app;
  request = supertest(app);
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  const admin = await createUser("ADMIN", 51);
  const treasurer = await createUser("TREASURER", 52);
  const secretary = await createUser("SECRETARY", 53);
  const member = await createUser("MEMBER", 54);
  adminToken = admin.token;
  treasurerToken = treasurer.token;
  secretaryToken = secretary.token;
  memberToken = member.token;
});

after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

async function seedFinancialRecords() {
  const admin = await User.findOne({ role: "ADMIN" });
  await Donation.create([
    { donationNumber: "DON-2027-9001", receiptNumber: "BPC-2027-9001", donorName: "Verified One", amountPaise: 50000, currency: "INR", paymentMethod: "CASH", paymentStatus: "VERIFIED", donationDate: new Date("2027-02-10T00:00:00Z"), purpose: "SARASWATI_PUJA_2027", createdBy: admin._id, updatedBy: admin._id },
    { donationNumber: "DON-2027-9002", receiptNumber: "BPC-2027-9002", donorName: "Verified UPI", amountPaise: 30000, currency: "INR", paymentMethod: "UPI", paymentStatus: "VERIFIED", donationDate: new Date("2027-02-15T00:00:00Z"), purpose: "SARASWATI_PUJA_2027", createdBy: admin._id, updatedBy: admin._id },
    { donationNumber: "DON-2027-9003", receiptNumber: "BPC-2027-9003", donorName: "Pending One", amountPaise: 90000, currency: "INR", paymentMethod: "CASH", paymentStatus: "PENDING", donationDate: new Date("2027-02-12T00:00:00Z"), purpose: "GENERAL", createdBy: admin._id, updatedBy: admin._id },
    { donationNumber: "DON-2027-9004", receiptNumber: "BPC-2027-9004", donorName: "Refunded One", amountPaise: 40000, currency: "INR", paymentMethod: "UPI", paymentStatus: "REFUNDED", donationDate: new Date("2027-02-12T00:00:00Z"), purpose: "GENERAL", createdBy: admin._id, updatedBy: admin._id }
  ]);
  await Expense.create([
    { expenseNumber: "EXP-2027-9001", title: "Decoration approved", description: "Test", category: "Decoration and Lighting", amountPaise: 40000, paidAmountPaise: 20000, currency: "INR", paymentMethod: "CASH", paymentStatus: "PARTIALLY_PAID", approvalStatus: "APPROVED", expenseDate: new Date("2027-02-10T00:00:00Z"), submittedBy: admin._id, createdBy: admin._id, updatedBy: admin._id },
    { expenseNumber: "EXP-2027-9002", title: "Pending expense", description: "Test", category: "Miscellaneous", amountPaise: 70000, paidAmountPaise: 0, currency: "INR", paymentMethod: "CASH", paymentStatus: "UNPAID", approvalStatus: "PENDING", expenseDate: new Date("2027-02-11T00:00:00Z"), submittedBy: admin._id, createdBy: admin._id, updatedBy: admin._id },
    { expenseNumber: "EXP-2027-9003", title: "Transport approved", description: "Test", category: "Transportation", amountPaise: 30000, paidAmountPaise: 30000, currency: "INR", paymentMethod: "UPI", paymentStatus: "PAID", approvalStatus: "APPROVED", expenseDate: new Date("2027-02-20T00:00:00Z"), submittedBy: admin._id, createdBy: admin._id, updatedBy: admin._id }
  ]);
}

test("financial summary uses only verified donations and approved expenses", async () => {
  await seedFinancialRecords();
  const response = await request.get("/api/v1/reports/financial/summary?year=2027").set(auth(treasurerToken));
  assert.equal(response.status, 200);
  assert.equal(response.body.data.summary.totalVerifiedDonationsPaise, 80000);
  assert.equal(response.body.data.summary.verifiedDonationCount, 2);
  assert.equal(response.body.data.summary.totalApprovedExpensesPaise, 70000);
  assert.equal(response.body.data.summary.approvedExpenseCount, 2);
  assert.equal(response.body.data.summary.netIncomePaise, 10000);
  assert.equal(response.body.data.summary.pendingDonationCount, 1);
  assert.equal(response.body.data.summary.pendingExpenseCount, 0);
  assert.equal(response.body.data.summary.totalOutstandingExpensesPaise, 20000);
});

test("date range boundaries and monthly aggregation are correct", async () => {
  await seedFinancialRecords();
  const monthly = await request.get("/api/v1/reports/financial/monthly?year=2027&month=2").set(auth(adminToken));
  assert.equal(monthly.status, 200);
  assert.equal(monthly.body.data.months.length, 1);
  assert.equal(monthly.body.data.months[0].incomePaise, 80000);
  assert.equal(monthly.body.data.months[0].expenditurePaise, 70000);
  assert.equal(monthly.body.data.months[0].netPaise, 10000);

  const range = await request.get("/api/v1/reports/financial/summary?startDate=2027-02-10&endDate=2027-02-10").set(auth(treasurerToken));
  assert.equal(range.status, 200);
  assert.equal(range.body.data.summary.totalVerifiedDonationsPaise, 50000);
  assert.equal(range.body.data.summary.totalApprovedExpensesPaise, 40000);

  const invalid = await request.get("/api/v1/reports/financial/summary?startDate=2027-03-01&endDate=2027-02-01").set(auth(adminToken));
  assert.equal(invalid.status, 400);
});

test("category and payment-method reports aggregate correctly", async () => {
  await seedFinancialRecords();
  const category = await request.get("/api/v1/reports/financial/categories?year=2027").set(auth(adminToken));
  assert.equal(category.status, 200);
  assert.equal(category.body.data.categories.find((item) => item.category === "Decoration and Lighting").totalPaise, 40000);
  assert.equal(category.body.data.categories.find((item) => item.category === "Transportation").paidPaise, 30000);

  const methods = await request.get("/api/v1/reports/financial/payment-methods?year=2027").set(auth(treasurerToken));
  assert.equal(methods.status, 200);
  assert.equal(methods.body.data.paymentMethods.find((item) => item.paymentMethod === "CASH").totalPaise, 50000);
  assert.equal(methods.body.data.paymentMethods.find((item) => item.paymentMethod === "UPI").totalPaise, 30000);
});

test("donation exports include donor names, references, statuses and totals", async () => {
  await seedFinancialRecords();
  await Donation.collection.insertMany([
    {
      donationNumber: "DON-2027-9101",
      receiptNumber: "BPC-2027-9101",
      donorName: "",
      amountPaise: 25000,
      currency: "INR",
      paymentMethod: "UPI",
      paymentStatus: "REJECTED",
      verificationStatus: "REJECTED",
      transactionReference: "UPI-REJECTED-1",
      donationDate: new Date("2027-02-20T00:00:00Z"),
      purpose: "GENERAL",
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      donationNumber: "DON-2027-9102",
      receiptNumber: "BPC-2027-9102",
      donorName: "Hundred Rupees",
      amountPaise: 10000,
      currency: "INR",
      paymentMethod: "CASH",
      paymentStatus: "VERIFIED",
      verificationStatus: "VERIFIED",
      donationDate: new Date("2027-02-21T00:00:00Z"),
      purpose: "GENERAL",
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      donationNumber: "DON-2027-9103",
      receiptNumber: "BPC-2027-9103",
      donorName: "Thousand Rupees",
      amountPaise: 100000,
      currency: "INR",
      paymentMethod: "CASH",
      paymentStatus: "PENDING",
      verificationStatus: "PENDING",
      donationDate: new Date("2027-02-22T00:00:00Z"),
      purpose: "GENERAL",
      createdAt: new Date(),
      updatedAt: new Date()
    }
  ]);

  const csv = await request.get("/api/v1/reports/financial/export?type=donations&year=2027&format=csv").set(auth(adminToken));
  assert.equal(csv.status, 200);
  assert.match(csv.text, /Donor name/);
  assert.match(csv.text, /Verified One/);
  assert.match(csv.text, /Pending One/);
  assert.match(csv.text, /UPI-REJECTED-1/);
  assert.match(csv.text, /Anonymous/);
  assert.match(csv.text, /REJECTED/);
  assert.match(csv.text, /"500\.00"/);
  assert.match(csv.text, /"300\.00"/);
  assert.match(csv.text, /"100\.00"/);
  assert.match(csv.text, /"1000\.00"/);

  const xls = await request.get("/api/v1/reports/financial/export?type=donations&year=2027&format=xls").set(auth(treasurerToken));
  assert.equal(xls.status, 200);
  assert.match(xls.headers["content-type"], /ms-excel/);
  assert.match(xls.text, /Donor name/);
  assert.match(xls.text, /Verified One/);

  const pdf = await request.get("/api/v1/reports/financial/export?type=donations&year=2027&format=pdf").set(auth(treasurerToken));
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers["content-type"], "application/pdf");
  assert.equal(pdf.body?.toString().startsWith("%PDF"), true);
  assert.equal(Buffer.isBuffer(pdf.body), true);
  assert.match(pdf.body.toString("ascii"), /Verified One|Total verified amount/);

  const summary = await request.get("/api/v1/reports/financial/summary?year=2027").set(auth(treasurerToken));
  assert.equal(summary.status, 200);
  assert.equal(summary.body.data.summary.totalVerifiedDonationsPaise, 90000);
  assert.equal(summary.body.data.summary.totalDonationsPaise, 345000);
  assert.equal(summary.body.data.summary.totalDonationCount, 7);
});

test("only ADMIN and TREASURER can export; MEMBER and SECRETARY cannot", async () => {
  await seedFinancialRecords();
  for (const token of [adminToken, treasurerToken]) {
    const csv = await request.get("/api/v1/reports/financial/export?type=donations&year=2027").set(auth(token));
    assert.equal(csv.status, 200);
    assert.equal(csv.headers["content-type"].startsWith("text/csv"), true);
    assert.match(csv.text, /Donation number/);
    assert.doesNotMatch(csv.text, /donorName|@test\.local/);
  }
  const secretary = await request.get("/api/v1/reports/financial/export?type=donations&year=2027").set(auth(secretaryToken));
  assert.equal(secretary.status, 403);
  const member = await request.get("/api/v1/reports/financial/summary?year=2027").set(auth(memberToken));
  assert.equal(member.status, 403);
});

test("SECRETARY cannot access financial reports", async () => {
  await seedFinancialRecords();
  const summary = await request.get("/api/v1/reports/financial/summary?year=2027").set(auth(secretaryToken));
  assert.equal(summary.status, 403);
  const categories = await request.get("/api/v1/reports/financial/categories?year=2027").set(auth(secretaryToken));
  assert.equal(categories.status, 403);
  const transactions = await request.get("/api/v1/reports/financial/donations?year=2027").set(auth(secretaryToken));
  assert.equal(transactions.status, 403);
});
