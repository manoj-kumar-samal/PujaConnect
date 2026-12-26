import { z } from "zod";
import { Donation } from "../models/Donation.js";
import { Expense } from "../models/Expense.js";

export const reportQuerySchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  category: z.string().trim().max(100).optional(),
  paymentMethod: z.enum(["CASH", "UPI", "BANK_TRANSFER", "ONLINE"]).optional()
  ,status: z.enum(["PENDING", "VERIFIED", "REJECTED", "REFUNDED"]).optional(),
  type: z.enum(["donations", "expenses", "category-expenses", "payment-method-donations"]).optional(),
  format: z.enum(["csv", "xls", "pdf"]).optional()
}).strict();

export function validateReportQuery(query) {
  const parsed = reportQuerySchema.safeParse(query);
  if (!parsed.success) {
    const error = new Error("Invalid report filters");
    error.statusCode = 400;
    error.details = parsed.error.flatten();
    throw error;
  }
  const result = parsed.data;
  if (result.startDate && result.endDate && result.endDate < result.startDate) {
    const error = new Error("End date must be on or after start date");
    error.statusCode = 400;
    throw error;
  }
  if (result.month && !result.year) {
    result.year = new Date().getUTCFullYear();
  }
  return result;
}

export function getReportDateRange(query) {
  if (query.month && query.year) {
    const start = new Date(Date.UTC(query.year, query.month - 1, 1));
    const end = new Date(Date.UTC(query.year, query.month, 1));
    return { start, end, inclusiveEnd: false };
  }
  if (query.year) {
    return {
      start: new Date(Date.UTC(query.year, 0, 1)),
      end: new Date(Date.UTC(query.year + 1, 0, 1)),
      inclusiveEnd: false
    };
  }
  if (query.startDate || query.endDate) {
    const start = query.startDate
      ? new Date(Date.UTC(query.startDate.getUTCFullYear(), query.startDate.getUTCMonth(), query.startDate.getUTCDate()))
      : new Date(0);
    let end;
    if (query.endDate) {
      end = new Date(Date.UTC(query.endDate.getUTCFullYear(), query.endDate.getUTCMonth(), query.endDate.getUTCDate() + 1));
    } else {
      end = new Date("2100-01-01T00:00:00.000Z");
    }
    return { start, end, inclusiveEnd: false };
  }
  return { start: null, end: null, inclusiveEnd: false };
}

function dateMatch(field, range) {
  if (!range.start || !range.end) return {};
  return { [field]: { $gte: range.start, $lt: range.end } };
}

export async function getFinancialSummary(query = {}) {
  const range = getReportDateRange(query);
  const baseDonationFilter = { ...dateMatch("donationDate", range) };
  if (query.paymentMethod) baseDonationFilter.paymentMethod = query.paymentMethod;
  if (query.status) baseDonationFilter.paymentStatus = query.status;
  const donationFilter = { ...baseDonationFilter, paymentStatus: "VERIFIED" };
  const [totalDonationStats] = await Donation.aggregate([
    { $match: baseDonationFilter },
    { $group: { _id: null, totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } }
  ]);
  const expenseFilter = { approvalStatus: "APPROVED", ...dateMatch("expenseDate", range) };

  const [donationStats] = await Donation.aggregate([
    { $match: donationFilter },
    { $group: { _id: null, totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } }
  ]);
  const [expenseStats] = await Expense.aggregate([
    { $match: expenseFilter },
    { $group: {
      _id: null,
      approvedPaise: { $sum: "$amountPaise" },
      paidPaise: { $sum: "$paidAmountPaise" },
      count: { $sum: 1 }
    } }
  ]);
  const [pendingDonationStats] = await Donation.aggregate([
    { $match: { paymentStatus: "PENDING", ...dateMatch("donationDate", range) } },
    { $group: { _id: null, totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } }
  ]);
  const pendingExpenseStats = null;
  const totalVerifiedDonationsPaise = donationStats?.totalPaise || 0;
  const totalApprovedExpensesPaise = expenseStats?.approvedPaise || 0;
  const totalPaidExpensesPaise = expenseStats?.paidPaise || 0;
  return {
    totalDonationsPaise: totalDonationStats?.totalPaise || 0,
    totalDonationCount: totalDonationStats?.count || 0,
    totalVerifiedDonationsPaise,
    verifiedDonationCount: donationStats?.count || 0,
    totalApprovedExpensesPaise,
    approvedExpenseCount: expenseStats?.count || 0,
    totalPaidExpensesPaise,
    totalOutstandingExpensesPaise: Math.max(0, totalApprovedExpensesPaise - totalPaidExpensesPaise),
    netIncomePaise: totalVerifiedDonationsPaise - totalApprovedExpensesPaise,
    pendingDonationsPaise: pendingDonationStats?.totalPaise || 0,
    pendingDonationCount: pendingDonationStats?.count || 0,
    pendingExpensesPaise: 0,
    pendingExpenseCount: 0
  };
}

export async function getMonthlyFinancialReport(query = {}) {
  const range = getReportDateRange(query);
  const start = range.start || new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const end = range.end || new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 1));
  const months = [];
  for (let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)); cursor < end;) {
    const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    const [donations] = await Donation.aggregate([
      { $match: { paymentStatus: "VERIFIED", donationDate: { $gte: cursor, $lt: monthEnd } } },
      { $group: { _id: null, totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } }
    ]);
    const [expenses] = await Expense.aggregate([
      { $match: { approvalStatus: "APPROVED", expenseDate: { $gte: cursor, $lt: monthEnd } } },
      { $group: { _id: null, totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } }
    ]);
    const incomePaise = donations?.totalPaise || 0;
    const expenditurePaise = expenses?.totalPaise || 0;
    months.push({
      key: `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}`,
      incomePaise,
      expenditurePaise,
      netPaise: incomePaise - expenditurePaise,
      donationCount: donations?.count || 0,
      expenseCount: expenses?.count || 0
    });
    cursor = monthEnd;
  }
  return months;
}

export async function getCategoryExpenseReport(query = {}) {
  const range = getReportDateRange(query);
  const filter = { approvalStatus: "APPROVED", ...dateMatch("expenseDate", range) };
  if (query.category) filter.category = query.category;
  return Expense.aggregate([
    { $match: filter },
    { $group: { _id: "$category", totalPaise: { $sum: "$amountPaise" }, paidPaise: { $sum: "$paidAmountPaise" }, count: { $sum: 1 } } },
    { $sort: { totalPaise: -1 } }
  ]).then((rows) => rows.map((row) => ({
    category: row._id || "Miscellaneous",
    totalPaise: row.totalPaise || 0,
    paidPaise: row.paidPaise || 0,
    outstandingPaise: Math.max(0, (row.totalPaise || 0) - (row.paidPaise || 0)),
    count: row.count || 0
  })));
}

export async function getPaymentMethodDonationReport(query = {}) {
  const range = getReportDateRange(query);
  const filter = { paymentStatus: "VERIFIED", ...dateMatch("donationDate", range) };
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  return Donation.aggregate([
    { $match: filter },
    { $group: { _id: "$paymentMethod", totalPaise: { $sum: "$amountPaise" }, count: { $sum: 1 } } },
    { $sort: { totalPaise: -1 } }
  ]).then((rows) => rows.map((row) => ({ paymentMethod: row._id, totalPaise: row.totalPaise || 0, count: row.count || 0 })));
}

export async function getDonationReport(query = {}) {
  const range = getReportDateRange(query);
  const filter = { ...dateMatch("donationDate", range) };
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
  if (query.status) filter.paymentStatus = query.status;
  const donations = await Donation.find(filter)
    .populate("donorMemberId", "fullName")
    .populate("donorUserId", "fullName")
    .sort({ donationDate: -1, createdAt: -1 })
    .select("donationNumber receiptNumber donorName donorMemberId donorUserId amountPaise paymentMethod paymentStatus transactionReference verificationStatus donationDate purpose");
  return donations.map((donation) => {
    const memberName = donation.donorMemberId?.fullName?.trim();
    const userName = donation.donorUserId?.fullName?.trim();
    const donorName = donation.donorName?.trim() || memberName || userName || "Anonymous";
    return {
      id: donation._id.toString(),
      donationNumber: donation.donationNumber,
      receiptNumber: donation.receiptNumber,
      donorName,
      amountPaise: donation.amountPaise,
      paymentMethod: donation.paymentMethod,
      paymentStatus: donation.paymentStatus,
      verificationStatus: donation.verificationStatus || donation.paymentStatus,
      transactionReference: donation.transactionReference || "",
      donationDate: donation.donationDate,
      purpose: donation.purpose
    };
  });
}

export async function getExpenseReport(query = {}) {
  const range = getReportDateRange(query);
  const filter = { ...dateMatch("expenseDate", range) };
  if (query.category) filter.category = query.category;
  if (query.status) filter.paymentStatus = query.status;
  return Expense.find(filter).sort({ expenseDate: -1, createdAt: -1 }).select("expenseNumber title category amountPaise paidAmountPaise paymentStatus expenseDate");
}
