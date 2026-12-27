import "dotenv/config";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { connectDatabase } from "../config/database.js";
import { User } from "../models/User.js";
import { hashPassword, validatePasswordStrength } from "../utils/password.js";
import { requestEmailVerification } from "../services/email.service.js";

async function seed() {
  if (!env.ADMIN_SEED_EMAIL || !env.ADMIN_SEED_PASSWORD) {
    throw new Error("Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD in the environment");
  }
  if (!validatePasswordStrength(env.ADMIN_SEED_PASSWORD)) {
    throw new Error("ADMIN_SEED_PASSWORD does not meet the required password policy");
  }

  await connectDatabase();
  const email = env.ADMIN_SEED_EMAIL.trim().toLowerCase();
  const existing = await User.findOne({ email });

  if (existing) {
    existing.role = "ADMIN";
    existing.accountStatus = "ACTIVE";
    await existing.save();
    if (!existing.emailVerified) await requestEmailVerification(existing._id, email);
  } else {
    const admin = await User.create({
      fullName: "PujaConnect Administrator",
      email,
      role: "ADMIN",
      accountStatus: "ACTIVE",
      emailVerified: false,
      passwordHash: await hashPassword(env.ADMIN_SEED_PASSWORD)
    });
    await requestEmailVerification(admin._id, email);
  }

  console.log("Administrator seed completed for the configured account.");
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect();
  process.exit(1);
});
