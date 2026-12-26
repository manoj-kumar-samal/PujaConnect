import "dotenv/config";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import { Member } from "../models/Member.js";

async function run() {
  await connectDatabase();
  const apply = process.argv.includes("--apply");
  const count = await Member.countDocuments({ membershipCategory: { $exists: true } });

  console.log(`Found ${count} member records with obsolete membershipCategory.`);
  if (!apply) {
    console.log("Dry run only. Re-run with --apply after confirming the backup.");
    await mongoose.disconnect();
    return;
  }

  const result = await Member.updateMany(
    { membershipCategory: { $exists: true } },
    { $unset: { membershipCategory: "" } }
  );
  console.log(`Removed membershipCategory from ${result.modifiedCount} member records.`);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect();
  process.exit(1);
});
