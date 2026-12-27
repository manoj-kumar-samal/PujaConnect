import "dotenv/config";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import { User } from "../models/User.js";
import { Member } from "../models/Member.js";

function readArguments(argv) {
  const args = new Set(argv);
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--emails") values.emails = argv[index + 1]?.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean) || [];
    if (argv[index] === "--phones") values.phones = argv[index + 1]?.split(",").map((value) => value.trim()).filter(Boolean) || [];
  }
  return { args, values };
}

async function main() {
  const { args, values } = readArguments(process.argv.slice(2));
  if (!args.has("--confirm") || (!values.emails?.length && !values.phones?.length)) {
    throw new Error("Usage: npm run migration:remove-login-accounts -- --confirm --emails=a@x.com,b@x.com");
  }
  await connectDatabase();
  const criteria = [];
  if (values.emails?.length) criteria.push({ email: { $in: values.emails } });
  if (values.phones?.length) criteria.push({ phone: { $in: values.phones } });
  const selected = await User.find({ $or: criteria }).select("_id email phone role");
  if (!selected.length) {
    console.log("No selected login accounts found.");
    await mongoose.disconnect();
    return;
  }
  if (selected.some((user) => user.role === "ADMIN")) {
    throw new Error("Refusing to remove an ADMIN account. Select only non-admin login accounts.");
  }
  const adminCount = await User.countDocuments({ role: "ADMIN", accountStatus: "ACTIVE" });
  if (adminCount < 1) throw new Error("Refusing to proceed without an active initial/other ADMIN account.");

  for (const user of selected) {
    await Member.updateMany(
      { linkedUserId: user._id },
      { $set: { linkedUserId: null, updatedBy: null } }
    );
    await User.deleteOne({ _id: user._id });
  }
  await mongoose.disconnect();
  console.log(`Removed ${selected.length} explicitly selected login account(s). Historical records were preserved.`);
}

main().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
