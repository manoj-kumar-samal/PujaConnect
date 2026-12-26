import { Donation } from "../models/Donation.js";
import { FinancialCounter } from "../models/FinancialCounter.js";
import { AuditLog } from "../models/AuditLog.js";

async function nextIdentifierForYear(prefix, label, year) {
  const key = `${label}:${year}`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const counter = await FinancialCounter.findOneAndUpdate(
      { _id: key },
      { $inc: { sequence: 1 } },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );
    const identifier = `${prefix}-${year}-${String(counter.sequence).padStart(4, "0")}`;
    const field = label === "donation" ? "donationNumber" : "receiptNumber";
    if (!(await Donation.exists({ [field]: identifier }))) return identifier;
  }
  throw new Error(`Unable to allocate a unique ${label} identifier`);
}

export function generateDonationIdentifiers(donationDate = new Date()) {
  const year = new Date(donationDate).getUTCFullYear();
  const nextDonation = async () => nextIdentifierForYear("DON", "donation", year);
  const nextReceipt = async () => nextIdentifierForYear("BPC", "receipt", year);
  return Promise.all([
    nextDonation(),
    nextReceipt()
  ]);
}

export async function recordDonationAudit(actor, action, donation, details = {}) {
  await AuditLog.create({
    action,
    actorId: actor._id,
    targetId: actor._id,
    details: {
      entityType: "Donation",
      donationId: donation._id.toString(),
      donationNumber: donation.donationNumber,
      receiptNumber: donation.receiptNumber,
      ...details
    },
    ipAddress: null
  });
}
