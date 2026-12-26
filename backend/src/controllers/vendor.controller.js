import { z } from "zod";
import mongoose from "mongoose";
import { Vendor } from "../models/Vendor.js";
import { Expense } from "../models/Expense.js";
import { AuditLog } from "../models/AuditLog.js";

const phone = z.string().trim().min(10).max(20).regex(/^\+?[0-9][0-9\s()-]*$/, "Invalid phone number");
const baseSchema = z.object({
  vendorName: z.string().trim().min(2).max(150),
  contactPerson: z.string().trim().max(100).optional().or(z.literal("")).transform((v) => v || null),
  phoneNumber: z.union([phone, z.literal("")]).optional().transform((v) => v || null),
  email: z.union([z.string().email().trim().toLowerCase(), z.literal("")]).optional().transform((v) => v || null),
  address: z.union([z.string().trim().max(500), z.literal("")]).optional().transform((v) => v || null),
  businessType: z.union([z.string().trim().max(100), z.literal("")]).optional().transform((v) => v || null),
  notes: z.union([z.string().trim().max(2000), z.literal("")]).optional().transform((v) => v || null)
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
function financialRole(role) { return role === "ADMIN" || role === "TREASURER"; }
async function audit(actor, action, vendor, details = {}) {
  await AuditLog.create({ action, actorId: actor._id, targetId: null, details: { entityType: "Vendor", vendorId: vendor._id.toString(), vendorName: vendor.vendorName, ...details }, ipAddress: null });
}

export async function listVendors(req, res, next) {
  try {
    if (!financialRole(req.user.role)) return res.status(403).json({ success: false, message: "Vendor records are restricted" });
    const q = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      status: z.enum(["ACTIVE", "INACTIVE"]).optional()
    }).safeParse(req.query);
    if (!q.success) { const error = new Error("Invalid query parameters"); error.statusCode = 400; error.details = q.error.flatten(); throw error; }
    const filter = {};
    if (q.data.status) filter.isActive = q.data.status === "ACTIVE";
    if (q.data.search) {
      const escaped = q.data.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [{ vendorName: { $regex: escaped, $options: "i" } }, { contactPerson: { $regex: escaped, $options: "i" } }, { phoneNumber: { $regex: escaped, $options: "i" } }];
    }
    const [vendors, total] = await Promise.all([
      Vendor.find(filter).select("+address +notes").sort({ vendorName: 1 }).skip((q.data.page - 1) * q.data.limit).limit(q.data.limit),
      Vendor.countDocuments(filter)
    ]);
    res.json({ success: true, data: { vendors: vendors.map((v) => ({ ...v.toObject(), id: v._id })), pagination: { page: q.data.page, limit: q.data.limit, total, totalPages: Math.ceil(total / q.data.limit) } } });
  } catch (error) { next(error); }
}

export async function getVendor(req, res, next) {
  try {
    if (!financialRole(req.user.role)) return res.status(403).json({ success: false, message: "Vendor records are restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Vendor not found" });
    const vendor = await Vendor.findById(req.params.id).select("+address +notes");
    if (!vendor) return res.status(404).json({ success: false, message: "Vendor not found" });
    res.json({ success: true, data: { vendor: { ...vendor.toObject(), id: vendor._id } } });
  } catch (error) { next(error); }
}

export async function createVendor(req, res, next) {
  try {
    if (req.user.role !== "ADMIN" && req.user.role !== "TREASURER") return res.status(403).json({ success: false, message: "Only administrators and treasurers can manage vendors" });
    const input = validate(baseSchema, req.body);
    const vendor = await Vendor.create({ ...input, isActive: true, createdBy: req.user._id, updatedBy: req.user._id });
    await audit(req.user, "VENDOR_CREATED", vendor);
    res.status(201).json({ success: true, data: { vendor: { ...vendor.toObject(), id: vendor._id } } });
  } catch (error) {
    if (error.code === 11000) { error.statusCode = 409; error.message = "Duplicate vendor"; }
    next(error);
  }
}

export async function updateVendor(req, res, next) {
  try {
    if (req.user.role !== "ADMIN" && req.user.role !== "TREASURER") return res.status(403).json({ success: false, message: "Only administrators and treasurers can manage vendors" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Vendor not found" });
    const input = validate(baseSchema.partial(), req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const vendor = await Vendor.findById(req.params.id).select("+address +notes");
    if (!vendor) return res.status(404).json({ success: false, message: "Vendor not found" });
    const before = vendor.toObject();
    Object.assign(vendor, input, { updatedBy: req.user._id });
    await vendor.save();
    await audit(req.user, "VENDOR_UPDATED", vendor, { before: { vendorName: before.vendorName }, after: { vendorName: vendor.vendorName } });
    res.json({ success: true, data: { vendor: { ...vendor.toObject(), id: vendor._id } } });
  } catch (error) { next(error); }
}

export async function changeVendorStatus(req, res, next) {
  try {
    if (req.user.role !== "ADMIN" && req.user.role !== "TREASURER") return res.status(403).json({ success: false, message: "Only administrators and treasurers can manage vendors" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Vendor not found" });
    const input = validate(z.object({ isActive: z.boolean() }).strict(), req.body);
    const vendor = await Vendor.findById(req.params.id);
    if (!vendor) return res.status(404).json({ success: false, message: "Vendor not found" });
    if (!input.isActive) {
      const linked = await Expense.exists({ vendorId: vendor._id });
      if (linked) vendor.isActive = false;
      else vendor.isActive = false;
    } else vendor.isActive = true;
    vendor.updatedBy = req.user._id;
    await vendor.save();
    await audit(req.user, input.isActive ? "VENDOR_UPDATED" : "VENDOR_DEACTIVATED", vendor, { isActive: vendor.isActive });
    res.json({ success: true, data: { vendor: { ...vendor.toObject(), id: vendor._id } } });
  } catch (error) { next(error); }
}
