import { z } from "zod";
import { ExpenseCategory } from "../models/ExpenseCategory.js";
import { INITIAL_EXPENSE_CATEGORIES } from "../models/Expense.js";
import { AuditLog } from "../models/AuditLog.js";
import mongoose from "mongoose";

export async function ensureInitialCategories() {
  for (const name of INITIAL_EXPENSE_CATEGORIES) {
    await ExpenseCategory.updateOne(
      { name },
      { $setOnInsert: { name, isActive: true, createdBy: null, updatedBy: null } },
      { upsert: true }
    );
  }
}

export async function listExpenseCategories(req, res, next) {
  try {
    if (req.user.role !== "ADMIN" && req.user.role !== "TREASURER") return res.status(403).json({ success: false, message: "Categories are restricted" });
    await ensureInitialCategories();
    const categories = await ExpenseCategory.find(["ADMIN", "TREASURER"].includes(req.user.role) ? {} : { isActive: true }).sort({ name: 1 });
    res.json({ success: true, data: { categories } });
  } catch (error) { next(error); }
}

export async function createExpenseCategory(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can manage categories" });
    const input = z.object({ name: z.string().trim().min(2).max(100) }).strict().safeParse(req.body);
    if (!input.success) { const error = new Error("Invalid request"); error.statusCode = 400; error.details = input.error.flatten(); throw error; }
    const existing = await ExpenseCategory.findOne({ name: new RegExp(`^${input.data.name}$`, "i") });
    if (existing) return res.status(409).json({ success: false, message: "Expense category already exists" });
    const category = await ExpenseCategory.create({ name: input.data.name, createdBy: req.user._id, updatedBy: req.user._id });
    await AuditLog.create({ action: "EXPENSE_CATEGORY_CREATED", actorId: req.user._id, details: { entityType: "ExpenseCategory", categoryId: category._id.toString(), name: category.name }, ipAddress: null });
    res.status(201).json({ success: true, data: { category } });
  } catch (error) { next(error); }
}

export async function updateExpenseCategory(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can manage categories" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Category not found" });
    const input = z.object({ name: z.string().trim().min(2).max(100) }).strict().safeParse(req.body);
    if (!input.success) { const error = new Error("Invalid request"); error.statusCode = 400; error.details = input.error.flatten(); throw error; }
    const category = await ExpenseCategory.findById(req.params.id);
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });
    const duplicate = await ExpenseCategory.findOne({ _id: { $ne: category._id }, name: new RegExp(`^${input.data.name}$`, "i") });
    if (duplicate) return res.status(409).json({ success: false, message: "Expense category already exists" });
    const before = category.name;
    category.name = input.data.name;
    category.updatedBy = req.user._id;
    await category.save();
    await AuditLog.create({ action: "EXPENSE_CATEGORY_UPDATED", actorId: req.user._id, details: { entityType: "ExpenseCategory", categoryId: category._id.toString(), beforeName: before, afterName: category.name }, ipAddress: null });
    res.json({ success: true, data: { category } });
  } catch (error) { next(error); }
}

export async function changeExpenseCategoryStatus(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Only administrators and treasurers can manage categories" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Category not found" });
    const input = z.object({ isActive: z.boolean() }).strict().safeParse(req.body);
    if (!input.success) { const error = new Error("Invalid request"); error.statusCode = 400; error.details = input.error.flatten(); throw error; }
    const category = await ExpenseCategory.findById(req.params.id);
    if (!category) return res.status(404).json({ success: false, message: "Category not found" });
    category.isActive = input.data.isActive;
    category.updatedBy = req.user._id;
    await category.save();
    await AuditLog.create({ action: "EXPENSE_CATEGORY_STATUS_CHANGED", actorId: req.user._id, details: { entityType: "ExpenseCategory", categoryId: category._id.toString(), name: category.name, isActive: category.isActive }, ipAddress: null });
    res.json({ success: true, data: { category } });
  } catch (error) { next(error); }
}
