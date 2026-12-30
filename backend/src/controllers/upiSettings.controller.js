import mongoose from "mongoose";
import { z } from "zod";
import {
  createUpiSettings as createSettings,
  getActiveUpiSettings as findActiveSettings,
  listUpiSettings as findSettings,
  setUpiSettingsActive,
  updateUpiSettings as updateSettings
} from "../services/upiSettings.service.js";

const upiId = z.string().trim().min(4).max(255).regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}@[A-Za-z0-9][A-Za-z0-9.-]{0,62}[A-Za-z0-9]$/);
const payeeName = z.string().trim().min(2).max(120).regex(/^[^\u0000-\u001F\u007F]+$/);

function validate(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const error = new Error("Invalid UPI settings");
    error.statusCode = 400;
    error.details = parsed.error.flatten();
    throw error;
  }
  return parsed.data;
}

function serialize(settings) {
  return {
    id: settings._id,
    upiId: settings.upiId,
    payeeName: settings.payeeName,
    isActive: settings.isActive,
    createdAt: settings.createdAt,
    updatedAt: settings.updatedAt
  };
}

export async function getActiveUpiSettings(_req, res, next) {
  try {
    const settings = await findActiveSettings();
    res.json({ success: true, data: { upiSettings: settings ? serialize(settings) : null } });
  } catch (error) {
    next(error);
  }
}

export async function listUpiSettings(_req, res, next) {
  try {
    const settings = await findSettings();
    res.json({ success: true, data: { upiSettings: settings.map(serialize) } });
  } catch (error) {
    next(error);
  }
}

export async function createUpiSettings(req, res, next) {
  try {
    const input = validate(z.object({ upiId, payeeName }).strict(), req.body);
    const settings = await createSettings(input, req.user._id);
    res.status(201).json({ success: true, data: { upiSettings: serialize(settings) } });
  } catch (error) {
    next(error);
  }
}

export async function updateUpiSettings(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ success: false, message: "UPI settings not found" });
    }
    const input = validate(z.object({
      upiId: upiId.optional(),
      payeeName: payeeName.optional()
    }).strict().refine((value) => Object.keys(value).length > 0), req.body);
    const settings = await updateSettings(req.params.id, input, req.user._id);
    if (!settings) return res.status(404).json({ success: false, message: "UPI settings not found" });
    res.json({ success: true, data: { upiSettings: serialize(settings) } });
  } catch (error) {
    next(error);
  }
}

async function setActive(req, res, active, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ success: false, message: "UPI settings not found" });
  }
  try {
    const settings = await setUpiSettingsActive(req.params.id, active, req.user._id);
    return res.json({ success: true, data: { upiSettings: serialize(settings) } });
  } catch (error) {
    return next(error);
  }
}

export function activateUpiSettings(req, res, next) {
  return setActive(req, res, true, next);
}

export function deactivateUpiSettings(req, res, next) {
  return setActive(req, res, false, next);
}
