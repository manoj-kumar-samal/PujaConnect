import mongoose from "mongoose";
import { User } from "../models/User.js";
import { Member } from "../models/Member.js";
import { Donation } from "../models/Donation.js";
import { Task } from "../models/Task.js";
import { Event } from "../models/Event.js";
import {
  countRegisteredCommitteeMembers,
  countActiveCommitteeMembers,
  countNewlyJoinedCommitteeMembers
} from "./member.service.js";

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
  const verifiedDonations = await sumPaise(db, "donations", "paymentStatus", "VERIFIED");
  const approvedExpenses = await (async () => {
    if (!(await collectionExists(db, "expenses"))) return 0;
    const [result] = await collection(db, "expenses").aggregate([
      { $match: { approvalStatus: "APPROVED" } },
      { $group: { _id: null, total: { $sum: { $ifNull: ["$amountPaise", 0] } } } }
    ]).toArray();
    return result?.total || 0;
  })();
  const [expenseStats] = await (async () => {
    if (!(await collectionExists(db, "expenses"))) return [{}];
    return collection(db, "expenses").aggregate([
      { $match: { approvalStatus: "APPROVED" } },
      { $group: {
        _id: null,
        approvedAmountPaise: { $sum: { $ifNull: ["$amountPaise", 0] } },
        paidAmountPaise: { $sum: { $ifNull: ["$paidAmountPaise", 0] } }
      } }
    ]).toArray();
  })();
  const pendingExpenseCount = 0;
  const recentExpenses = await (async () => {
    if (!(await collectionExists(db, "expenses"))) return [];
    return collection(db, "expenses").find({}).sort({ expenseDate: -1, createdAt: -1 }).limit(10).toArray();
  })();
  const expenseCategoryBreakdown = await (async () => {
    if (!(await collectionExists(db, "expenses"))) return [];
    return collection(db, "expenses").aggregate([
      { $match: { approvalStatus: "APPROVED" } },
      { $group: { _id: "$category", amountPaise: { $sum: "$amountPaise" } } },
      { $sort: { amountPaise: -1 } }
    ]).toArray();
  })();
  const memberCount = await countRegisteredCommitteeMembers();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const [donationStats] = await Donation.aggregate([
    { $match: { paymentStatus: "VERIFIED" } },
    { $group: {
      _id: null,
      todayVerifiedPaise: { $sum: { $cond: [{ $and: [{ $gte: ["$verifiedAt", today] }, { $lt: ["$verifiedAt", tomorrow] }] }, "$amountPaise", 0] } },
      donorNames: { $addToSet: "$donorName" }
    } }
  ]);
  const pendingDonationCount = await Donation.countDocuments({ paymentStatus: "PENDING" });
  const numberOfDonors = donationStats?.donorNames?.length || 0;
  const taskStats = [{
    activeTasks: await Task.countDocuments({ status: { $nin: ["COMPLETED", "CANCELLED"] } }),
    pendingTasks: await Task.countDocuments({ status: "TODO" }),
    inProgressTasks: await Task.countDocuments({ status: "IN_PROGRESS" }),
    completedTasks: await Task.countDocuments({ status: "COMPLETED" }),
    overdueTasks: await Task.countDocuments({ dueDate: { $ne: null, $lt: new Date() }, status: { $nin: ["COMPLETED", "CANCELLED"] } })
  }];
  const [recentTaskAssignments] = await Promise.all([
    Task.find({}).populate("assignedTo", "fullName role").sort({ createdAt: -1 }).limit(10)
  ]);
  const activeMemberCount = await countActiveCommitteeMembers();
  const inactiveMemberCount = await Member.countDocuments({ status: "INACTIVE" });
  const newlyJoinedStart = new Date();
  newlyJoinedStart.setDate(newlyJoinedStart.getDate() - 30);
  const newlyJoinedMemberCount = await countNewlyJoinedCommitteeMembers(newlyJoinedStart);
  const linkedMemberIds = await Member.distinct("linkedUserId", { linkedUserId: { $ne: null } });
  const roleDistribution = await User.aggregate([
    { $match: { _id: { $in: linkedMemberIds }, role: { $in: ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"] } } },
    { $group: { _id: "$role", count: { $sum: 1 } } },
    { $sort: { count: -1 } }
  ]).then((rows) => rows.map((row) => ({ role: row._id, count: row.count })));

  let upcomingEvents = 0;
  let pendingVerifications = 0;
  if (await collectionExists(db, "events")) {
    upcomingEvents = await collection(db, "events").countDocuments({
      startDateTime: { $gte: new Date() },
      status: "PUBLISHED"
    });
  }
  if (await collectionExists(db, "donations")) {
    pendingVerifications = await collection(db, "donations").countDocuments({ status: "PENDING" });
  }

  return {
    activeTasks: taskStats[0]?.activeTasks || 0,
    pendingTasks: taskStats[0]?.pendingTasks || 0,
    inProgressTasks: taskStats[0]?.inProgressTasks || 0,
    completedTasks: taskStats[0]?.completedTasks || 0,
    overdueTasks: taskStats[0]?.overdueTasks || 0,
    recentTaskAssignments,
    totalVerifiedDonationsPaise: verifiedDonations,
    todayVerifiedDonationsPaise: donationStats?.todayVerifiedPaise || 0,
    pendingDonationCount,
    numberOfDonors,
    totalApprovedExpensesPaise: approvedExpenses,
    totalPaidExpenseAmountPaise: expenseStats?.paidAmountPaise || 0,
    outstandingExpenseAmountPaise: Math.max(0, (expenseStats?.approvedAmountPaise || 0) - (expenseStats?.paidAmountPaise || 0)),
    pendingExpenseApprovals: pendingExpenseCount,
    recentExpenses,
    expenseCategoryBreakdown: expenseCategoryBreakdown.map((item) => ({ category: item._id || "Miscellaneous", amountPaise: item.amountPaise })),
    availableBalancePaise: verifiedDonations - approvedExpenses,
    registeredMembers: memberCount,
    totalMembers: memberCount,
    activeMembers: activeMemberCount,
    inactiveMembers: inactiveMemberCount,
    newlyJoinedMembers: newlyJoinedMemberCount,
    roleDistribution,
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

  await aggregate("donations", "paymentStatus", "VERIFIED", "donationDate", "amountPaise", "donationsPaise");
  await aggregate("expenses", "approvalStatus", "APPROVED", "expenseDate", "amountPaise", "expensesPaise");
  return buckets;
}

export async function getPaymentDistribution() {
  const db = mongoose.connection.db;
  if (!(await collectionExists(db, "donations"))) return [];
  return collection(db, "donations").aggregate([
    { $match: { paymentStatus: "VERIFIED" } },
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
    startDateTime: { $gte: new Date() },
    status: { $ne: "UNPUBLISHED" }
  }).sort({ startDateTime: 1 }).limit(limit).toArray();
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
      { userId: id },
      { assignedTo: userId },
      { assigneeId: userId },
      { userId: userId }
    ]
  };
  return collection(db, "tasks").find(query).sort({ dueDate: 1, createdAt: -1 }).limit(limit).toArray();
}
