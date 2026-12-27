import { z } from "zod";
import mongoose from "mongoose";
import { Expense, EXPENSE_PAYMENT_METHODS, EXPENSE_PAYMENT_STATUSES } from "../models/Expense.js";
import { Vendor } from "../models/Vendor.js";
import { AuditLog } from "../models/AuditLog.js";
import { generateExpenseNumber, recordExpenseAudit } from "../services/expense.service.js";
import { notifyFinancialUsers } from "../services/notification.service.js";

const createSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(2000).optional().or(z.literal("")).transform((v) => v || null),
  category: z.string().trim().min(2).max(100),
  amountPaise: z.number().int().min(1).max(100000000000),
  paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS),
  expenseDate: z.coerce.date(),
  vendorId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal("")]).optional(),
  dueDate: z.coerce.date().optional(),
  receiptUrl: z.union([z.string().url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !["localhost", "127.0.0.1", "::1"].includes(url.hostname) && !url.username && !url.password;
  }, "Receipt URL must be a safe public HTTPS URL"), z.literal("")]).optional().transform((v) => v || null),
  invoiceNumber: z.string().trim().max(100).optional().or(z.literal("")).transform((v) => v || null),
  transactionReference: z.string().trim().max(200).optional().or(z.literal("")).transform((v) => v || null),
  notes: z.string().trim().max(2000).optional().or(z.literal("")).transform((v) => v || null)
}).strict();

const updateSchema = z.object({
  title: z.string().trim().min(2).max(150).optional(),
  description: z.union([z.string().trim().max(2000), z.literal("")]).optional().transform((v) => v || null),
  category: z.string().trim().min(2).max(100).optional(),
  amountPaise: z.number().int().min(1).max(100000000000).optional(),
  correctionReason: z.string().trim().min(3).max(500).optional(),
  vendorId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal("")]).optional(),
  paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS).optional(),
  expenseDate: z.coerce.date().optional(),
  dueDate: z.union([z.coerce.date(), z.literal("")]).optional(),
  receiptUrl: z.union([z.string().url().refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !["localhost", "127.0.0.1", "::1"].includes(url.hostname) && !url.username && !url.password;
  }, "Receipt URL must be a safe public HTTPS URL"), z.literal("")]).optional().transform((v) => v || null),
  invoiceNumber: z.union([z.string().trim().max(100), z.literal("")]).optional().transform((v) => v || null),
  transactionReference: z.union([z.string().trim().max(200), z.literal("")]).optional().transform((v) => v || null)
}).strict();

function validate(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const error = new Error("Invalid request");
    error.statusCode = 400;
    error.details = result.error.flatten();
    throw error;
  }
  return result.data;
}
function canView(role) { return ["ADMIN", "SECRETARY", "TREASURER"].includes(role); }
function canManage(role) { return role === "ADMIN" || role === "TREASURER"; }
function serialize(expense) {
  const obj = expense.toObject ? expense.toObject() : { ...expense };
  obj.id = obj._id;
  delete obj._id;
  delete obj.__v;
  delete obj.corrections;
  delete obj.createdBy;
  delete obj.updatedBy;
  return obj;
}
function beforeAmountChanged(expense, nextAmountPaise) {
  return expense.amountPaise !== nextAmountPaise;
}

function duplicateError(error) {
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || "field";
    const e = new Error(`Duplicate ${field}`);
    e.statusCode = 409;
    return e;
  }
  return error;
}

export async function listExpenses(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Expense records are restricted" });
    const parsed = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      category: z.string().trim().max(100).optional(),
      paymentStatus: z.enum(EXPENSE_PAYMENT_STATUSES).optional(),
      dateFrom: z.coerce.date().optional(),
      dateTo: z.coerce.date().optional(),
      sort: z.enum(["expenseDate", "-expenseDate", "amountPaise", "-amountPaise", "createdAt", "-createdAt", "title", "-title"]).default("-expenseDate")
    }).safeParse(req.query);
    if (!parsed.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; error.details = parsed.error.flatten(); throw error; }
    const q = parsed.data;
    const filter = {};
    if (q.category) filter.category = q.category;
    if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
    if (q.dateFrom || q.dateTo) {
      filter.expenseDate = {};
      if (q.dateFrom) filter.expenseDate.$gte = q.dateFrom;
      if (q.dateTo) { const end = new Date(q.dateTo); end.setHours(23, 59, 59, 999); filter.expenseDate.$lte = end; }
    }
    if (q.search) {
      const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const vendorMatches = await Vendor.find({ vendorName: { $regex: escaped, $options: "i" } }).select("_id");
      filter.$or = [
        { expenseNumber: { $regex: escaped, $options: "i" } },
        { title: { $regex: escaped, $options: "i" } },
        { vendorId: { $in: vendorMatches.map((vendor) => vendor._id) } }
      ];
    }
    const [expenses, total] = await Promise.all([
      Expense.find(filter).populate("vendorId", "vendorName").sort(q.sort).skip((q.page - 1) * q.limit).limit(q.limit),
      Expense.countDocuments(filter)
    ]);
    res.json({ success: true, data: { expenses: expenses.map(serialize), pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } } });
  } catch (error) { next(error); }
}

export async function getExpense(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Expense records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Expense not found" });
    const expense = await Expense.findById(req.params.id).populate("vendorId", "vendorName contactPerson phoneNumber email businessType").select("+corrections");
    if (!expense) return res.status(404).json({ success: false, message: "Expense not found" });
    res.json({ success: true, data: { expense: serialize(expense) } });
  } catch (error) { next(error); }
}

export async function createExpense(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can create expenses" });
    const input = validate(createSchema, req.body);
    if (input.vendorId) {
      const vendor = await Vendor.findById(input.vendorId);
      if (!vendor || !vendor.isActive) return res.status(400).json({ success: false, message: "Vendor is missing or inactive" });
    }
    let expense;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        expense = await Expense.create({
          ...input,
          vendorId: input.vendorId || null,
          dueDate: input.dueDate || null,
          currency: "INR",
          paymentStatus: "UNPAID",
          paidAmountPaise: 0,
          expenseNumber: await generateExpenseNumber(input.expenseDate),
          submittedBy: req.user._id,
          createdBy: req.user._id,
          updatedBy: req.user._id
        });
        break;
      } catch (error) {
        if (error.code !== 11000) throw duplicateError(error);
      }
    }
    if (!expense) throw new Error("Unable to create expense after identifier conflicts");
    await recordExpenseAudit(req.user, "EXPENSE_CREATED", expense, { amountPaise: expense.amountPaise, category: expense.category });
    await notifyFinancialUsers({
      senderId: req.user._id,
      type: "EXPENSE_CREATED",
      title: "Expense recorded",
      message: `${expense.expenseNumber}: ${expense.title}, ${(expense.amountPaise / 100).toFixed(2)} INR.`,
      relatedEntityId: expense._id,
      actionUrl: `/dashboard/expenses/${expense._id}`,
      dedupeKey: `expense-created:${expense._id.toString()}`
    });
    res.status(201).json({ success: true, data: { expense: serialize(expense) } });
  } catch (error) { next(duplicateError(error)); }
}

export async function updateExpense(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Expense records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Expense not found" });
    const input = validate(updateSchema, req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const expense = await Expense.findById(req.params.id).select("+corrections");
    if (!expense) return res.status(404).json({ success: false, message: "Expense not found" });
    if (input.amountPaise !== undefined) {
      if (input.amountPaise < expense.paidAmountPaise) return res.status(400).json({ success: false, message: "Expense amount cannot be below paid amount" });
      if (beforeAmountChanged(expense, input.amountPaise)) {
        expense.corrections.push({ previousAmountPaise: expense.amountPaise, correctedAmountPaise: input.amountPaise, reason: input.correctionReason || "Expense amount updated", correctedBy: req.user._id, correctedAt: new Date() });
      }
    }

    const before = expense.toObject();
    for (const [key, value] of Object.entries(input)) {
      if (key !== "correctionReason") {
        if (key === "vendorId") expense.vendorId = value || null;
        else expense[key] = value;
      }
    }
    expense.updatedBy = req.user._id;
    await expense.save();
    if (before.amountPaise !== expense.amountPaise) {
      await recordExpenseAudit(req.user, "EXPENSE_FINANCIAL_CORRECTION", expense, { beforeAmountPaise: before.amountPaise, afterAmountPaise: expense.amountPaise, reason: input.correctionReason });
      await notifyFinancialUsers({
        senderId: req.user._id,
        type: "EXPENSE_FINANCIAL_CORRECTION",
        title: "Expense amount corrected",
        message: `${expense.expenseNumber} amount changed to ${(expense.amountPaise / 100).toFixed(2)} INR.`,
        relatedEntityId: expense._id,
        actionUrl: `/dashboard/expenses/${expense._id}`,
        dedupeKey: `expense-correction:${expense._id.toString()}:${expense.updatedAt.toISOString()}`
      });
    } else {
      await recordExpenseAudit(req.user, "EXPENSE_UPDATED", expense, { updatedFields: Object.keys(input).filter((key) => key !== "correctionReason") });
    }
    res.json({ success: true, data: { expense: serialize(expense) } });
  } catch (error) { next(duplicateError(error)); }
}

export async function deleteExpense(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Expense records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Expense not found" });
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ success: false, message: "Expense not found" });
    await Expense.deleteOne({ _id: expense._id });
    await AuditLog.create({
      action: "EXPENSE_DELETED",
      actorId: req.user._id,
      targetId: expense._id,
      details: { entityType: "Expense", expenseNumber: expense.expenseNumber },
      ipAddress: req.ip
    });
    await notifyFinancialUsers({
      senderId: req.user._id,
      type: "EXPENSE_DELETED",
      title: "Expense removed",
      message: `Expense ${expense.expenseNumber} was removed.`,
      relatedEntityId: expense._id,
      actionUrl: "/dashboard/expenses",
      dedupeKey: `expense-deleted:${expense._id.toString()}`
    });
    res.json({ success: true, message: "Expense deleted" });
  } catch (error) { next(error); }
}

export async function recordExpensePayment(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can record payments" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Expense not found" });
    const input = validate(z.object({
      amountPaise: z.number().int().positive().max(100000000000),
      paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS),
      paymentDate: z.coerce.date(),
      transactionReference: z.string().trim().max(200).optional().or(z.literal("")).transform((v) => v || null),
      idempotencyKey: z.string().trim().min(8).max(100)
    }).strict(), req.body);
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ success: false, message: "Expense not found" });
    if (expense.payments.some((payment) => input.idempotencyKey && payment.idempotencyKey === input.idempotencyKey)) {
      return res.status(409).json({ success: false, message: "Duplicate payment submission" });
    }
    const nextPaid = expense.paidAmountPaise + input.amountPaise;
    if (nextPaid > expense.amountPaise) return res.status(400).json({ success: false, message: "Payment exceeds the expense amount" });
    const paymentStatus = nextPaid === 0 ? "UNPAID" : nextPaid === expense.amountPaise ? "PAID" : "PARTIALLY_PAID";
    const updated = await Expense.findOneAndUpdate(
      {
        _id: expense._id,
        paidAmountPaise: expense.paidAmountPaise,
        __v: expense.__v,
        payments: { $not: { $elemMatch: { idempotencyKey: input.idempotencyKey } } }
      },
      {
        $push: { payments: { ...input, recordedBy: req.user._id, recordedAt: new Date() } },
        $set: { paidAmountPaise: nextPaid, paymentStatus, updatedBy: req.user._id },
        $inc: { __v: 1 }
      },
      { returnDocument: "after" }
    );
    if (!updated) return res.status(409).json({ success: false, message: "Expense changed concurrently. Reload and retry." });
    await recordExpenseAudit(req.user, "EXPENSE_PAYMENT_RECORDED", updated, { amountPaise: input.amountPaise, paymentMethod: input.paymentMethod, paymentStatus });
    await notifyFinancialUsers({
      senderId: req.user._id,
      type: "EXPENSE_PAYMENT_RECORDED",
      title: "Expense payment recorded",
      message: `${updated.expenseNumber}: ${(input.amountPaise / 100).toFixed(2)} INR recorded; status ${paymentStatus.toLowerCase().replace("_", " ")}.`,
      relatedEntityId: updated._id,
      actionUrl: `/dashboard/expenses/${updated._id}`,
      dedupeKey: `expense-payment:${updated._id.toString()}:${input.idempotencyKey}`
    });
    res.json({ success: true, data: { expense: serialize(updated) } });
  } catch (error) { next(error); }
}

export async function getExpenseHistory(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Expense history is restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Expense not found" });
    const expense = await Expense.findById(req.params.id);
    if (!expense) return res.status(404).json({ success: false, message: "Expense not found" });
    const history = await AuditLog.find({ "details.entityType": "Expense", "details.expenseId": expense._id.toString() }).sort({ createdAt: -1 }).limit(200).populate("actorId", "fullName role");
    res.json({ success: true, data: { history } });
  } catch (error) { next(error); }
}

export async function getExpenseStats(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Expense reports are restricted" });
    const [summary] = await Expense.aggregate([
      { $match: { approvalStatus: "APPROVED" } },
      { $group: {
        _id: null,
        totalApprovedPaise: { $sum: "$amountPaise" },
        totalPaidPaise: { $sum: "$paidAmountPaise" }
      } }
    ]);
    const recentExpenses = await Expense.find({}).sort({ expenseDate: -1, createdAt: -1 }).limit(10);
    const categoryBreakdown = await Expense.aggregate([
      { $match: { approvalStatus: "APPROVED" } },
      { $group: { _id: "$category", amountPaise: { $sum: "$amountPaise" } } },
      { $sort: { amountPaise: -1 } }
    ]);
    const totalApprovedPaise = summary?.totalApprovedPaise || 0;
    const totalPaidPaise = summary?.totalPaidPaise || 0;
    res.json({ success: true, data: {
      totalApprovedExpensesPaise: totalApprovedPaise,
      totalPaidAmountPaise: totalPaidPaise,
      outstandingAmountPaise: Math.max(0, totalApprovedPaise - totalPaidPaise),
      recentExpenses: recentExpenses.map(serialize),
      categoryBreakdown: categoryBreakdown.map((item) => ({ category: item._id, amountPaise: item.amountPaise }))
    } });
  } catch (error) { next(error); }
}
