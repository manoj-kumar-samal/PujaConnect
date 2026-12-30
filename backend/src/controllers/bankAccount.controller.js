import mongoose from "mongoose";
import { z } from "zod";
import { CommitteeBankAccount } from "../models/CommitteeBankAccount.js";

const accountFields = {
  accountHolderName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().min(6).max(34).regex(/^[A-Za-z0-9 -]+$/),
  ifscCode: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  branchName: z.union([z.string().trim().max(120), z.literal("")]).optional().transform((value) => value || null)
};

function validate(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const error = new Error("Invalid bank account details");
    error.statusCode = 400;
    error.details = parsed.error.flatten();
    throw error;
  }
  return parsed.data;
}

function serialize(account) {
  return {
    id: account._id,
    accountHolderName: account.accountHolderName,
    bankName: account.bankName,
    accountNumber: account.accountNumber,
    ifscCode: account.ifscCode,
    branchName: account.branchName,
    isActive: account.isActive,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt
  };
}

export async function getActiveBankAccount(_req, res, next) {
  try {
    const account = await CommitteeBankAccount.findOne({ isActive: true });
    res.json({ success: true, data: { bankAccount: account ? serialize(account) : null } });
  } catch (error) {
    next(error);
  }
}

export async function listBankAccounts(_req, res, next) {
  try {
    const accounts = await CommitteeBankAccount.find().sort({ createdAt: -1 });
    res.json({ success: true, data: { bankAccounts: accounts.map(serialize) } });
  } catch (error) {
    next(error);
  }
}

export async function createBankAccount(req, res, next) {
  try {
    const input = validate(z.object(accountFields).strict(), req.body);
    const account = await CommitteeBankAccount.create({
      ...input,
      isActive: false,
      createdBy: req.user._id,
      updatedBy: req.user._id
    });
    res.status(201).json({ success: true, data: { bankAccount: serialize(account) } });
  } catch (error) {
    next(error);
  }
}

export async function updateBankAccount(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, message: "Bank account not found" });
    }
    const input = validate(z.object({
      accountHolderName: accountFields.accountHolderName.optional(),
      bankName: accountFields.bankName.optional(),
      accountNumber: accountFields.accountNumber.optional(),
      ifscCode: accountFields.ifscCode.optional(),
      branchName: accountFields.branchName
    }).strict().refine((value) => Object.keys(value).length > 0), req.body);
    const account = await CommitteeBankAccount.findByIdAndUpdate(
      req.params.id,
      { $set: { ...input, updatedBy: req.user._id } },
      { returnDocument: "after", runValidators: true }
    );
    if (!account) return res.status(404).json({ success: false, message: "Bank account not found" });
    res.json({ success: true, data: { bankAccount: serialize(account) } });
  } catch (error) {
    next(error);
  }
}

async function setActive(req, res, active, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ success: false, message: "Bank account not found" });
  }
  const session = await mongoose.startSession();
  let account;
  try {
    await session.withTransaction(async () => {
      const target = await CommitteeBankAccount.findById(req.params.id).session(session);
      if (!target) {
        const error = new Error("Bank account not found");
        error.statusCode = 404;
        throw error;
      }
      if (active) {
        await CommitteeBankAccount.updateMany(
          { isActive: true, _id: { $ne: target._id } },
          { $set: { isActive: false, updatedBy: req.user._id } },
          { session }
        );
      }
      target.isActive = active;
      target.updatedBy = req.user._id;
      account = await target.save({ session });
    });
    return res.json({ success: true, data: { bankAccount: serialize(account) } });
  } catch (error) {
    if (error?.code === 11000) {
      const conflict = new Error("Another bank account was activated concurrently. Refresh and retry.");
      conflict.statusCode = 409;
      return next(conflict);
    }
    return next(error);
  } finally {
    await session.endSession();
  }
}

export function activateBankAccount(req, res, next) {
  return setActive(req, res, true, next);
}

export function deactivateBankAccount(req, res, next) {
  return setActive(req, res, false, next);
}
