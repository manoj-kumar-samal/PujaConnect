import { z } from "zod";
import mongoose from "mongoose";
import { Donation, PAYMENT_METHODS, PAYMENT_STATUSES, DONATION_PURPOSES } from "../models/Donation.js";
import { User } from "../models/User.js";
import { AuditLog } from "../models/AuditLog.js";
import { CommitteeBankAccount } from "../models/CommitteeBankAccount.js";
import { Member } from "../models/Member.js";
import { generateDonationIdentifiers, recordDonationAudit } from "../services/donation.service.js";
import { createNotificationSafely, notifyFinancialUsers } from "../services/notification.service.js";
import { emailDonationReceipt, ensureDonationReceiptPdf } from "../services/donationReceipt.service.js";

const rupeeRegex = /^\d+(\.\d{1,2})?$/;
const phoneSchema = z.string().trim().min(10).max(20).regex(/^\+?[0-9][0-9\s()-]*$/, "Invalid phone number");
const NEW_PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER"];

const createSchema = z.object({
  donorName: z.string().trim().min(2).max(100),
  donorMemberId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  donorUserId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  donorPhone: z.union([phoneSchema, z.literal("")]).optional().transform((v) => v || null),
  donorEmail: z.union([z.string().email().trim().toLowerCase(), z.literal("")]).optional().transform((v) => v || null),
  donorAddress: z.union([z.string().trim().min(1).max(500), z.literal("")]).optional().transform((v) => v || null),
  amountPaise: z.number().int().min(100).max(100000000000),
  amountRupees: z.union([z.number().positive(), z.string().regex(rupeeRegex)]).optional(),
  currency: z.literal("INR").optional(),
  paymentMethod: z.enum(NEW_PAYMENT_METHODS),
  donationDate: z.coerce.date(),
  purpose: z.enum(DONATION_PURPOSES).default("GENERAL"),
  transactionReference: z.string().trim().max(200).optional().or(z.literal("")).transform((v) => v || null),
  notes: z.union([z.string().trim().max(2000), z.literal("")]).optional().transform((v) => v || null),
  cashReceivedConfirmed: z.boolean().default(false)
}).strict();

const updateSchema = z.object({
  donorName: z.string().trim().min(2).max(100).optional(),
  donorMemberId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal(""), z.null()]).optional(),
  donorUserId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal(""), z.null()]).optional(),
  donorPhone: z.union([phoneSchema, z.literal("")]).optional().transform((v) => v || null),
  donorEmail: z.union([z.string().email().trim().toLowerCase(), z.literal("")]).optional().transform((v) => v || null),
  donorAddress: z.union([z.string().trim().max(500), z.literal("")]).optional().transform((v) => v || null),
  amountPaise: z.number().int().min(100).max(100000000000).optional(),
  paymentMethod: z.enum(NEW_PAYMENT_METHODS).optional(),
  transactionReference: z.union([z.string().trim().max(200), z.literal("")]).optional().transform((v) => v || null),
  donationDate: z.coerce.date().optional(),
  purpose: z.enum(DONATION_PURPOSES).optional(),
  notes: z.union([z.string().trim().max(2000), z.literal("")]).optional().transform((v) => v || null),
  paymentStatus: z.literal("REFUNDED").optional(),
  refundReason: z.string().trim().min(3).max(500).optional(),
  correctionReason: z.string().trim().min(3).max(500).optional()
}).strict();

function validate(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const error = new Error("Invalid request");
    error.statusCode = 400;
    error.details = result.error.flatten();
    throw error;
  }
  return result.data;
}

const publicDonationSchema = z.object({
  paymentMethod: z.enum(["UPI", "BANK_TRANSFER"]),
  donorName: z.string().trim().min(2).max(100),
  donorPhone: z.union([phoneSchema, z.literal("")]).optional().transform((v) => v || null),
  donorEmail: z.union([z.string().email().trim().toLowerCase(), z.literal("")]).optional().transform((v) => v || null),
  amountPaise: z.number().int().min(100).max(100000000000),
  transactionReference: z.string().trim().max(100).optional().transform((value) => value || null),
  bankAccountId: z.string().regex(/^[0-9a-fA-F]{24}$/).optional(),
  bankAccountUpdatedAt: z.coerce.date().optional(),
  purpose: z.enum(DONATION_PURPOSES).default("SARASWATI_PUJA_2027"),
  donationDate: z.coerce.date().optional()
}).strict().superRefine((input, ctx) => {
  if (input.paymentMethod === "BANK_TRANSFER" && !input.transactionReference) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["transactionReference"], message: "Transaction reference is required for bank transfers" });
  }
  if (
    input.transactionReference &&
    (input.transactionReference.length < 6 || !/^[A-Za-z0-9._-]+$/.test(input.transactionReference))
  ) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["transactionReference"], message: "Invalid transaction reference" });
  }
  if (input.paymentMethod === "BANK_TRANSFER" && !input.bankAccountId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bankAccountId"], message: "Bank account details are required" });
  }
  if (input.paymentMethod === "BANK_TRANSFER" && !input.bankAccountUpdatedAt) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bankAccountUpdatedAt"], message: "Refresh bank details before submitting" });
  }
  if (input.paymentMethod === "UPI" && input.bankAccountId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["bankAccountId"], message: "Bank account details are not valid for UPI" });
  }
});

function duplicateError(error) {
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || "field";
    const e = new Error(`Duplicate ${field}`);
    e.statusCode = 409;
    return e;
  }
  return error;
}

function canView(role) {
  return ["ADMIN", "SECRETARY", "TREASURER"].includes(role);
}
function canManage(role) {
  return role === "ADMIN" || role === "TREASURER";
}

function formatRupees(amountPaise) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amountPaise / 100);
}

async function notifyDonor(donation, actorId, status) {
  if (!donation.donorUserId) return;
  try {
    const recipient = await User.findById(donation.donorUserId).select("_id");
    if (!recipient) return;
    await createNotificationSafely({
      senderId: actorId,
      recipientId: recipient._id,
      type: status === "VERIFIED" ? "DONATION_VERIFIED" : "DONATION_REJECTED",
      title: status === "VERIFIED" ? "Donation verified" : "Donation rejected",
      message: `Your donation ${donation.donationNumber} was ${status.toLowerCase()}.`,
      relatedEntityType: "Donation",
      relatedEntityId: donation._id,
      actionUrl: "/dashboard/notifications",
      dedupeKey: `donation-decision:${donation._id.toString()}:${status}`
    });
  } catch (error) {
    console.error("Could not notify donor about donation status:", {
      donationId: donation._id.toString(),
      error: error.message
    });
  }
}

function serializeDonation(donation, req) {
  const obj = donation.toObject ? donation.toObject() : { ...donation };
  delete obj.corrections;
  delete obj.__v;
  obj.id = obj._id;
  delete obj._id;
  delete obj.createdBy;
  delete obj.updatedBy;
  if (req.user.role !== "ADMIN" && req.user.role !== "TREASURER") {
    delete obj.donorAddress;
    delete obj.notes;
    delete obj.bankAccountId;
    delete obj.bankAccountSnapshot;
  }
  return obj;
}

export async function listDonations(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
      paymentMethod: z.enum(PAYMENT_METHODS).optional(),
      purpose: z.enum(DONATION_PURPOSES).optional(),
      dateFrom: z.coerce.date().optional(),
      dateTo: z.coerce.date().optional(),
      sort: z.enum(["donationDate", "-donationDate", "amountPaise", "-amountPaise", "createdAt", "-createdAt", "donorName", "-donorName"]).default("-donationDate")
    }).safeParse(req.query);
    if (!query.success) {
      const error = new Error("Invalid query parameters");
      error.statusCode = 400;
      error.details = query.error.flatten();
      throw error;
    }
    const q = query.data;
    const filter = {};
    if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
    if (q.paymentMethod) filter.paymentMethod = q.paymentMethod;
    if (q.purpose) filter.purpose = q.purpose;
    if (q.dateFrom || q.dateTo) {
      filter.donationDate = {};
      if (q.dateFrom) filter.donationDate.$gte = q.dateFrom;
      if (q.dateTo) {
        const end = new Date(q.dateTo);
        end.setHours(23, 59, 59, 999);
        filter.donationDate.$lte = end;
      }
    }
    if (q.search) {
      const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { donorName: { $regex: escaped, $options: "i" } },
        { donorPhone: { $regex: escaped, $options: "i" } },
        { receiptNumber: { $regex: escaped, $options: "i" } }
      ];
    }
    const [donations, total] = await Promise.all([
      Donation.find(filter).sort(q.sort).skip((q.page - 1) * q.limit).limit(q.limit),
      Donation.countDocuments(filter)
    ]);
    res.json({
      success: true,
      data: {
        donations: donations.map((donation) => serializeDonation(donation, req)),
        pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) }
      }
    });
  } catch (error) { next(error); }
}

export async function getDonation(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const donation = await Donation.findById(req.params.id).select("+donorAddress +notes");
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    res.json({ success: true, data: { donation: serializeDonation(donation, req) } });
  } catch (error) { next(error); }
}

export async function getMyDonations(req, res, next) {
  try {
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20)
    }).safeParse(req.query);
    if (!query.success) return res.status(400).json({ success: false, message: "Invalid pagination parameters" });
    const { page, limit } = query.data;
    const filter = { donorUserId: req.user._id };
    const [donations, total] = await Promise.all([
      Donation.find(filter).sort({ donationDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Donation.countDocuments(filter)
    ]);
    res.json({
      success: true,
      data: {
        donations: donations.map((donation) => serializeDonation(donation, req)),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      }
    });
  } catch (error) { next(error); }
}

async function submitPublicDonationRequest(req, res, next) {
  try {
    const input = validate(publicDonationSchema, req.body);
    let donorUserId = null;
    if (req.user) {
      if (input.donorEmail) {
        const accountEmail = req.user.email?.trim().toLowerCase() || null;
        if (!req.user.emailVerified || !accountEmail || accountEmail !== input.donorEmail) {
          return res.status(403).json({
            success: false,
            message: "The submitted email must match your verified account email"
          });
        }
        donorUserId = req.user._id;
      }
    }
    const bankAccount = input.paymentMethod === "BANK_TRANSFER"
      ? await CommitteeBankAccount.findById(input.bankAccountId)
      : null;
    if (input.paymentMethod === "BANK_TRANSFER" && (
      !bankAccount ||
      !bankAccount.isActive ||
      bankAccount.updatedAt.getTime() !== input.bankAccountUpdatedAt.getTime()
    )) {
      return res.status(409).json({ success: false, message: "The displayed bank account is no longer available. Refresh and try again." });
    }
    if (input.transactionReference) {
      const existingReference = await Donation.exists({ transactionReference: input.transactionReference });
      if (existingReference) {
        return res.status(409).json({ success: false, message: "This transaction reference has already been submitted" });
      }
    }
    const donationDate = input.donationDate || new Date();
    const submissionSource = input.paymentMethod === "UPI" ? "PUBLIC_UPI" : "PUBLIC_BANK_TRANSFER";
    let donation;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const [donationNumber, receiptNumber] = await generateDonationIdentifiers(donationDate);
        donation = await Donation.create({
          donorName: input.donorName,
          donorPhone: input.donorPhone,
          donorEmail: input.donorEmail,
          donorUserId,
          amountPaise: input.amountPaise,
          currency: "INR",
          paymentMethod: input.paymentMethod,
          transactionReference: input.transactionReference,
          bankAccountId: bankAccount?._id || null,
          bankAccountSnapshot: bankAccount ? {
            accountHolderName: bankAccount.accountHolderName,
            bankName: bankAccount.bankName,
            accountNumber: bankAccount.accountNumber,
            ifscCode: bankAccount.ifscCode,
            branchName: bankAccount.branchName
          } : undefined,
          donationDate,
          purpose: input.purpose,
          paymentStatus: "PENDING",
          verificationStatus: "PENDING",
          submissionSource,
          createdBy: null,
          updatedBy: null,
          donationNumber,
          receiptNumber
        });
        break;
      } catch (error) {
        if (error.code === 11000) {
          if (error.keyPattern?.transactionReference) throw duplicateError(error);
        } else {
          throw duplicateError(error);
        }
      }
    }
    if (!donation) throw new Error("Unable to submit donation after identifier conflicts");
    await AuditLog.create({
      action: "PUBLIC_DONATION_SUBMITTED",
      actorId: null,
      targetId: null,
      details: {
        entityType: "Donation",
        donationId: donation._id.toString(),
        donationNumber: donation.donationNumber,
        receiptNumber: donation.receiptNumber,
        amountPaise: donation.amountPaise,
        paymentMethod: input.paymentMethod,
        submissionSource
      },
      ipAddress: req.ip
    });
    await notifyFinancialUsers({
      type: "DONATION_SUBMITTED",
      title: "Donation submitted",
      message: `Donation ${donation.donationNumber} was submitted for verification.`,
      relatedEntityId: donation._id,
      actionUrl: `/dashboard/donations/${donation._id}`,
      dedupeKey: `donation-submitted:${donation._id.toString()}`
    });
    res.status(201).json({
      success: true,
      data: {
        donation: {
          id: donation._id,
          donationNumber: donation.donationNumber,
          receiptNumber: donation.receiptNumber,
          donorName: donation.donorName,
          amountPaise: donation.amountPaise,
          paymentMethod: donation.paymentMethod,
          paymentStatus: donation.paymentStatus,
          transactionReference: donation.transactionReference,
          donationDate: donation.donationDate
        }
      }
    });
  } catch (error) { next(duplicateError(error)); }
}

export async function submitPublicUpiDonation(req, res, next) {
  req.body = { ...req.body, paymentMethod: "UPI" };
  return submitPublicDonationRequest(req, res, next);
}

export async function submitPublicDonation(req, res, next) {
  return submitPublicDonationRequest(req, res, next);
}

export async function createDonation(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators, secretaries and treasurers can create donations" });
    const input = validate(createSchema, req.body);
    if (input.cashReceivedConfirmed && !canManage(req.user.role)) {
      return res.status(403).json({ success: false, message: "Only administrators and treasurers can confirm cash receipt" });
    }
    if (input.donorUserId && !(await User.exists({ _id: input.donorUserId }))) {
      return res.status(400).json({ success: false, message: "Donor account was not found" });
    }
    if (input.donorMemberId && !(await Member.exists({ _id: input.donorMemberId }))) {
      return res.status(400).json({ success: false, message: "Donor member was not found" });
    }
    if (input.cashReceivedConfirmed && input.paymentMethod !== "CASH") {
      return res.status(400).json({ success: false, message: "Cash receipt confirmation is only valid for cash donations" });
    }
    if (input.transactionReference) {
      const existingReference = await Donation.exists({ transactionReference: input.transactionReference });
      if (existingReference) return res.status(409).json({ success: false, message: "Duplicate transaction reference" });
    }

    let donation;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const [donationNumber, receiptNumber] = await generateDonationIdentifiers(input.donationDate);
        const cashVerified = input.paymentMethod === "CASH" && input.cashReceivedConfirmed;
        donation = await Donation.create({
          donorName: input.donorName,
          donorMemberId: input.donorMemberId || null,
          donorUserId: input.donorUserId || null,
          donorPhone: input.donorPhone,
          donorEmail: input.donorEmail,
          donorAddress: input.donorAddress,
          amountPaise: input.amountPaise,
          currency: "INR",
          paymentMethod: input.paymentMethod,
          transactionReference: input.transactionReference,
          donationDate: input.donationDate,
          purpose: input.purpose,
          notes: input.notes,
          paymentStatus: cashVerified ? "VERIFIED" : "PENDING",
          verificationStatus: cashVerified ? "VERIFIED" : "PENDING",
          verifiedBy: cashVerified ? req.user._id : null,
          verifiedAt: cashVerified ? new Date() : null,
          receiptEmailStatus: input.paymentMethod === "CASH" ? "NOT_APPLICABLE" : "PENDING",
          submissionSource: req.user.role,
          donationNumber,
          receiptNumber,
          createdBy: req.user._id,
          updatedBy: req.user._id
        });
        break;
      } catch (error) {
        if (error.code === 11000) {
          if (error.keyPattern?.transactionReference) throw duplicateError(error);
        } else {
          throw duplicateError(error);
        }
      }
    }
    if (!donation) throw new Error("Unable to create donation after repeated identifier conflicts");
    await recordDonationAudit(req.user, input.cashReceivedConfirmed ? "DONATION_CASH_RECEIVED" : "DONATION_CREATED", donation, {
      amountPaise: donation.amountPaise,
      paymentMethod: donation.paymentMethod,
      cashReceivedConfirmed: input.cashReceivedConfirmed
    });
    if (input.cashReceivedConfirmed) {
      await notifyDonor(donation, req.user._id, "VERIFIED");
      try {
        await ensureDonationReceiptPdf(donation);
      } catch (error) {
        console.error("Donation receipt generation failed", {
          stage: "donation.receipt.generate",
          errorClass: error?.constructor?.name || "Error",
          code: /^[A-Z0-9_]+$/.test(String(error?.code || "")) ? error.code : "RECEIPT_GENERATION_FAILED"
        });
      }
    } else {
      await notifyFinancialUsers({
        senderId: req.user._id,
        type: "DONATION_SUBMITTED",
        title: "Donation submitted",
        message: `Donation ${donation.donationNumber} for ${formatRupees(donation.amountPaise)} is awaiting verification.`,
        relatedEntityId: donation._id,
        actionUrl: `/dashboard/donations/${donation._id}`,
        dedupeKey: `donation-submitted:${donation._id.toString()}`
      });
    }
    res.status(201).json({ success: true, data: { donation: serializeDonation(donation, req) } });
  } catch (error) { next(duplicateError(error)); }
}

export async function updateDonation(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const input = validate(updateSchema, req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const donation = await Donation.findById(req.params.id).select("+donorAddress +notes +corrections");
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    if (["VERIFIED", "REFUNDED"].includes(donation.paymentStatus) && input.amountPaise !== undefined) {
      if (!input.correctionReason) return res.status(400).json({ success: false, message: "A correction reason is required for verified or refunded amounts" });
      if (input.amountPaise === donation.amountPaise) delete input.amountPaise;
      else {
        donation.corrections.push({
          previousAmountPaise: donation.amountPaise,
          correctedAmountPaise: input.amountPaise,
          reason: input.correctionReason,
          correctedBy: req.user._id,
          correctedAt: new Date()
        });
      }

    }

    if (donation.paymentStatus === "VERIFIED" && input.paymentStatus === "REFUNDED") {
      if (!input.refundReason) return res.status(400).json({ success: false, message: "A refund reason is required" });
      donation.paymentStatus = "REFUNDED";
      donation.verificationStatus = "REFUNDED";
      donation.refundedAt = new Date();
      donation.refundReason = input.refundReason;
      donation.refundedBy = req.user._id;
    } else if (input.paymentStatus === "REFUNDED") {
      return res.status(400).json({ success: false, message: "Only verified donations can be refunded" });
    }

    const before = donation.toObject();
    for (const [key, value] of Object.entries(input)) {
      if (!["paymentStatus", "refundReason", "correctionReason", "amountPaise"].includes(key)) {
        donation[key] = ["donorMemberId", "donorUserId"].includes(key) && value === "" ? null : value;
      }
    }
    if (input.amountPaise !== undefined) donation.amountPaise = input.amountPaise;
    donation.updatedBy = req.user._id;
    await donation.save();

    if (input.amountPaise !== undefined && before.amountPaise !== donation.amountPaise) {
      await recordDonationAudit(req.user, "FINANCIAL_CORRECTION", donation, {
        beforeAmountPaise: before.amountPaise,
        afterAmountPaise: donation.amountPaise,
        reason: input.correctionReason
      });
    } else if (before.paymentStatus !== donation.paymentStatus) {
      await recordDonationAudit(req.user, "DONATION_REFUND_STATUS_CHANGED", donation, { beforeStatus: before.paymentStatus, afterStatus: donation.paymentStatus, reason: input.refundReason });
    } else {
      await recordDonationAudit(req.user, "DONATION_UPDATED", donation, { updatedFields: Object.keys(input).filter((key) => !["correctionReason", "refundReason"].includes(key)) });
    }
    res.json({ success: true, data: { donation: serializeDonation(donation, req) } });
  } catch (error) { next(duplicateError(error)); }
}

export async function deleteDonation(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const donation = await Donation.findById(req.params.id);
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    await Donation.deleteOne({ _id: donation._id });
    await AuditLog.create({
      action: "DONATION_DELETED",
      actorId: req.user._id,
      targetId: donation._id,
      details: { entityType: "Donation", donationNumber: donation.donationNumber, receiptNumber: donation.receiptNumber },
      ipAddress: req.ip
    });
    res.json({ success: true, message: "Donation deleted" });
  } catch (error) { next(error); }
}

export async function verifyDonation(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can verify donations" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const input = validate(z.object({
      cashReceivedConfirmed: z.boolean().optional()
    }).strict(), req.body);
    const existing = await Donation.findById(req.params.id).select("paymentMethod paymentStatus");
    if (!existing) return res.status(404).json({ success: false, message: "Donation not found" });
    if (existing.paymentStatus !== "PENDING") {
      return res.status(409).json({ success: false, message: "Only pending donations can be verified" });
    }
    if (existing.paymentMethod === "CASH" && input.cashReceivedConfirmed !== true) {
      return res.status(409).json({ success: false, message: "Cash donations require explicit physical receipt confirmation" });
    }
    const now = new Date();
    const donation = await Donation.findOneAndUpdate(
      { _id: req.params.id, paymentStatus: "PENDING" },
      {
        $set: {
          paymentStatus: "VERIFIED",
          verificationStatus: "VERIFIED",
          verifiedBy: req.user._id,
          verifiedAt: now,
          rejectionReason: null,
          updatedBy: req.user._id
        }
      },
      { returnDocument: "after", runValidators: true }
    );
    if (!donation) {
      if (!(await Donation.exists({ _id: req.params.id }))) return res.status(404).json({ success: false, message: "Donation not found" });
      return res.status(409).json({ success: false, message: "Only pending donations can be verified" });
    }
    await recordDonationAudit(req.user, "DONATION_VERIFIED", donation, { verifiedAt: donation.verifiedAt });
    await notifyDonor(donation, req.user._id, "VERIFIED");
    if (donation.paymentMethod === "CASH") {
      try {
        await ensureDonationReceiptPdf(donation);
      } catch (error) {
        console.error("Donation receipt generation failed", {
          stage: "donation.receipt.generate",
          errorClass: error?.constructor?.name || "Error",
          code: /^[A-Z0-9_]+$/.test(String(error?.code || "")) ? error.code : "RECEIPT_GENERATION_FAILED"
        });
      }
    } else {
      let pdf = null;
      try {
        pdf = await ensureDonationReceiptPdf(donation);
      } catch (error) {
        console.error("Donation receipt generation failed", {
          stage: "donation.receipt.generate",
          errorClass: error?.constructor?.name || "Error",
          code: /^[A-Z0-9_]+$/.test(String(error?.code || "")) ? error.code : "RECEIPT_GENERATION_FAILED"
        });
      }
      if (pdf) {
        await emailDonationReceipt(donation, pdf);
      }
    }
    const updatedDonation = await Donation.findById(donation._id);
    res.json({ success: true, data: { donation: serializeDonation(updatedDonation, req) } });
  } catch (error) { next(error); }
}

export async function retryDonationReceipt(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const donation = await Donation.findById(req.params.id);
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    if (donation.paymentStatus !== "VERIFIED") {
      return res.status(409).json({ success: false, message: "A receipt is available only after payment verification" });
    }
    const pdf = await ensureDonationReceiptPdf(donation);
    const receiptEmailStatus = await emailDonationReceipt(donation, pdf, { allowStaleSendingRetry: true });
    if (receiptEmailStatus === "FAILED") {
      return res.status(503).json({ success: false, message: "Receipt email delivery failed. Please retry later." });
    }
    res.json({ success: true, data: { receiptEmailStatus } });
  } catch (error) { next(error); }
}

export async function rejectDonation(req, res, next) {
  try {
    if (!canManage(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can reject donations" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const input = validate(z.object({ reason: z.string().trim().min(3).max(500) }).strict(), req.body);
    const donation = await Donation.findOneAndUpdate(
      { _id: req.params.id, paymentStatus: "PENDING" },
      {
        $set: {
          paymentStatus: "REJECTED",
          verificationStatus: "REJECTED",
          rejectionReason: input.reason,
          updatedBy: req.user._id
        }
      },
      { returnDocument: "after", runValidators: true }
    );
    if (!donation) {
      if (!(await Donation.exists({ _id: req.params.id }))) return res.status(404).json({ success: false, message: "Donation not found" });
      return res.status(409).json({ success: false, message: "Only pending donations can be rejected" });
    }
    await recordDonationAudit(req.user, "DONATION_REJECTED", donation, { reason: input.reason });
    await notifyDonor(donation, req.user._id, "REJECTED");
    res.json({ success: true, data: { donation: serializeDonation(donation, req) } });
  } catch (error) { next(error); }
}

export async function getDonationReceipt(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const donation = await Donation.findById(req.params.id);
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    const isDonor = donation.donorUserId?.toString() === req.user._id.toString();
    if (!canView(req.user.role) && !isDonor) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    res.json({
      success: true,
      data: {
        confirmed: donation.paymentStatus === "VERIFIED",
        receipt: {
          committeeName: "Bajaranga Puja Committee",
          committeeLocation: "Palapatana, Srirampur, Odisha",
          receiptNumber: donation.receiptNumber,
          donationNumber: donation.donationNumber,
          donorName: donation.donorName,
          amountPaise: donation.amountPaise,
          paymentMethod: donation.paymentMethod,
          donationDate: donation.donationDate,
          purpose: donation.purpose,
          status: donation.paymentStatus
        }
      }
    });
  } catch (error) { next(error); }
}

export async function getDonationReceiptPdf(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const donation = await Donation.findById(req.params.id).select("+receiptPdf");
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    const isDonor = donation.donorUserId?.toString() === req.user._id.toString();
    if (!canView(req.user.role) && !isDonor) return res.status(403).json({ success: false, message: "Financial records are restricted" });
    if (donation.paymentStatus !== "VERIFIED") {
      return res.status(409).json({ success: false, message: "A receipt is available only after payment verification" });
    }
    const pdf = await ensureDonationReceiptPdf(donation);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${donation.receiptNumber}.pdf"`,
      "Cache-Control": "private, no-store"
    });
    res.send(pdf);
  } catch (error) { next(error); }
}

export async function getDonationHistory(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Financial history is restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Donation not found" });
    const donation = await Donation.findById(req.params.id);
    if (!donation) return res.status(404).json({ success: false, message: "Donation not found" });
    const logs = await AuditLog.find({ "details.entityType": "Donation", "details.donationId": donation._id.toString() })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("actorId", "fullName role");
    res.json({ success: true, data: { history: logs } });
  } catch (error) { next(error); }
}

export async function getDonationStats(req, res, next) {
  try {
    if (!canView(req.user.role)) return res.status(403).json({ success: false, message: "Financial reports are restricted" });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const [summary] = await Donation.aggregate([
      { $match: { paymentStatus: "VERIFIED" } },
      { $group: {
        _id: null,
        totalVerifiedPaise: { $sum: "$amountPaise" },
        todayVerifiedPaise: { $sum: { $cond: [{ $and: [{ $gte: ["$verifiedAt", today] }, { $lt: ["$verifiedAt", tomorrow] }] }, "$amountPaise", 0] } },
        donorNames: { $addToSet: "$donorName" }
      } }
    ]);
    const pendingCount = await Donation.countDocuments({ paymentStatus: "PENDING" });
    const recent = await Donation.find({ paymentStatus: "VERIFIED" }).sort({ donationDate: -1, createdAt: -1 }).limit(10);
    res.json({
      success: true,
      data: {
        totalVerifiedDonationsPaise: summary?.totalVerifiedPaise || 0,
        todayVerifiedDonationsPaise: summary?.todayVerifiedPaise || 0,
        pendingDonations: pendingCount,
        numberOfDonors: summary?.donorNames?.length || 0,
        recentDonations: recent.map((donation) => serializeDonation(donation, req))
      }
    });
  } catch (error) { next(error); }
}
