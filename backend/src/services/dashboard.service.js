import mongoose from "mongoose";
import { User } from "../models/User.js";

function collection(db, name) {
  return db.collection(name);
}

async function collectionExists(db, name) {
  const collections = await db.listCollections({ name }).hasNext();
  return collections;
}

async function sumPaise(db, name, statusField, statusValue) {
  if (!(await collectionExists(db, name))) return 0;
  const pipeline = [
    { $match: { [statusField]: statusValue } },
    { $group: { _id: null, total: { $sum: { $ifNull: ["$amountPaise", 0] } } } }
  ];
  const [result] = await collection(db, name).aggregate(pipeline).toArray();
  return result?.total || 0;
}

function normalizeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function findRecent(db, name, limit) {
  if (!(await collectionExists(db, name))) return [];
  return collection(db, name).find({}).sort({ createdAt: -1 }).limit(limit).toArray();
}

export async function getDashboardSummary() {
  const db = mongoose.connection.db;
  const verifiedDonations = await sumPaise(db, "donations", "status", "VERIFIED");
  const approvedExpenses = await sumPaise(db, "expenses", "status", "APPROVED");
  const memberCount = await User.countDocuments({ role: "MEMBER", accountStatus: "ACTIVE" });
  const volunteerCount = await User.countDocuments({ role: "VOLUNTEER", accountStatus: "ACTIVE" });

  let upcomingEvents = 0;
  let pendingVerifications = 0;
  if (await collectionExists(db, "events")) {
    upcomingEvents = await collection(db, "events").countDocuments({
      startDate: { $gte: new Date() },
      status: { $ne: "UNPUBLISHED" }
    });
  }
  if (await collectionExists(db, "donations")) {
    pendingVerifications = await collection(db, "donations").countDocuments({ status: "PENDING" });
  }
  if (await collectionExists(db, "expenses")) {
    pendingVerifications += await collection(db, "expenses").countDocuments({ status: "PENDING" });
  }

  return {
    totalVerifiedDonationsPaise: verifiedDonations,
    totalApprovedExpensesPaise: approvedExpenses,
    availableBalancePaise: verifiedDonations - approvedExpenses,
    registeredMembers: memberCount,
    registeredVolunteers: volunteerCount,
    upcomingEvents,
    pendingVerificationItems: pendingVerifications
  };
}

export async function getMonthlyStatistics(months = 12) {
  const db = mongoose.connection.db;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setMonth(start.getMonth() - months + 1);
  start.setDate(1);

  const buckets = [];
  for (let i = 0; i < months; i += 1) {
    const date = new Date(start);
    date.setMonth(start.getMonth() + i);
    buckets.push({
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleString("en-IN", { month: "short", year: "numeric" }),
      donationsPaise: 0,
      expensesPaise: 0
    });
  }

  async function aggregate(name, statusField, statusValue, dateField, amountField, targetField) {
    if (!(await collectionExists(db, name))) return;
    const records = await collection(db, name).aggregate([
      { $match: { [statusField]: statusValue, [dateField]: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: `$${dateField}` } }, total: { $sum: { $ifNull: [`$${amountField}`, 0] } } } }
    ]).toArray();
    records.forEach((record) => {
      const bucket = buckets.find((item) => item.key === record._id);
      if (bucket) bucket[targetField] = record.total || 0;
    });
  }

  await aggregate("donations", "status", "VERIFIED", "paymentDate", "amountPaise", "donationsPaise");
  await aggregate("expenses", "status", "APPROVED", "expenseDate", "amountPaise", "expensesPaise");
  return buckets;
}

export async function getPaymentDistribution() {
  const db = mongoose.connection.db;
  if (!(await collectionExists(db, "donations"))) return [];
  return collection(db, "donations").aggregate([
    { $match: { status: "VERIFIED" } },
    { $group: { _id: { $ifNull: ["$paymentMethod", "Unknown"] }, amountPaise: { $sum: { $ifNull: ["$amountPaise", 0] } }, count: { $sum: 1 } } },
    { $sort: { amountPaise: -1 } }
  ]).toArray().then((rows) => rows.map((row) => ({
    method: row._id,
    amountPaise: row.amountPaise,
    count: row.count
  })));
}

export async function getRecentTransactions(page = 1, limit = 10) {
  const db = mongoose.connection.db;
  const donations = await findRecent(db, "donations", 100);
  const expenses = await findRecent(db, "expenses", 100);
  const transactions = [
    ...donations.map((item) => ({
      id: item._id?.toString(),
      reference: item.receiptNumber || item.transactionId || item._id?.toString(),
      name: item.donorName || null,
      type: "DONATION",
      amountPaise: item.amountPaise || 0,
      date: item.paymentDate || item.createdAt || null,
      paymentMethod: item.paymentMethod || null,
      status: item.status || "UNKNOWN"
    })),
    ...expenses.map((item) => ({
      id: item._id?.toString(),
      reference: item.referenceNumber || item._id?.toString(),
      name: item.vendorName || null,
      type: "EXPENSE",
      amountPaise: item.amountPaise || 0,
      date: item.expenseDate || item.createdAt || null,
      paymentMethod: item.paymentMethod || null,
      status: item.status || "UNKNOWN"
    }))
  ].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  const total = transactions.length;
  const offset = (page - 1) * limit;
  return {
    items: transactions.slice(offset, offset + limit),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
  };
}

export async function getUpcomingEvents(limit = 10) {
  const db = mongoose.connection.db;
  if (!(await collectionExists(db, "events"))) return [];
  return collection(db, "events").find({
    startDate: { $gte: new Date() },
    status: { $ne: "UNPUBLISHED" }
  }).sort({ startDate: 1 }).limit(limit).toArray();
}

export async function getRecentAnnouncements(limit = 10) {
  const db = mongoose.connection.db;
  if (!(await collectionExists(db, "announcements"))) return [];
  return collection(db, "announcements").find({
    status: { $in: ["PUBLISHED", "published", "Published"] }
  }).sort({ publishedAt: -1, createdAt: -1 }).limit(limit).toArray();
}

export async function getMyTasks(userId, limit = 20) {
  const db = mongoose.connection.db;
  if (!(await collectionExists(db, "tasks"))) return [];
  const id = new mongoose.Types.ObjectId(userId);
  const query = {
    $or: [
      { assignedTo: id },
      { assigneeId: id },
      { volunteerId: id },
      { userId: id },
      { assignedTo: userId },
      { assigneeId: userId },
      { volunteerId: userId },
      { userId: userId }
    ]
  };
  return collection(db, "tasks").find(query).sort({ dueDate: 1, createdAt: -1 }).limit(limit).toArray();
}
