import mongoose from "mongoose";
import { UpiSettings } from "../models/UpiSettings.js";

export function getActiveUpiSettings() {
  return UpiSettings.findOne({ isActive: true });
}

export function listUpiSettings() {
  return UpiSettings.find().sort({ createdAt: -1 });
}

export function createUpiSettings(input, userId) {
  return UpiSettings.create({
    ...input,
    isActive: false,
    createdBy: userId,
    updatedBy: userId
  });
}

export async function updateUpiSettings(id, input, userId) {
  return UpiSettings.findByIdAndUpdate(
    id,
    { $set: { ...input, updatedBy: userId } },
    { returnDocument: "after", runValidators: true }
  );
}

export async function setUpiSettingsActive(id, active, userId) {
  const session = await mongoose.startSession();
  let settings;
  try {
    await session.withTransaction(async () => {
      const target = await UpiSettings.findById(id).session(session);
      if (!target) {
        const error = new Error("UPI settings not found");
        error.statusCode = 404;
        throw error;
      }
      if (active) {
        await UpiSettings.updateMany(
          { isActive: true, _id: { $ne: target._id } },
          { $set: { isActive: false, updatedBy: userId } },
          { session }
        );
      }
      target.isActive = active;
      target.updatedBy = userId;
      settings = await target.save({ session });
    });
    return settings;
  } catch (error) {
    if (error?.code === 11000) {
      const conflict = new Error("Another UPI configuration was activated concurrently. Refresh and retry.");
      conflict.statusCode = 409;
      throw conflict;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
