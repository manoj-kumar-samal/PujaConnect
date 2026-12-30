import crypto from "node:crypto";
import { Donation } from "../models/Donation.js";
import { User } from "../models/User.js";
import { sendTransactionalEmail } from "./email.service.js";

function pdfEscape(value) {
  return String(value)
    .replace(/[^\x20-\x7e]/g, "?")
    .replace(/([\\()])/g, "\\$1");
}

function pdfDate(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : "Not recorded";
}

export function createDonationReceiptPdf(donation, receiptIssuedAt = donation.receiptIssuedAt || new Date()) {
  const rows = [
    "BAJARANGA PUJA COMMITTEE",
    "Palapatana, Srirampur, Odisha",
    "",
    `Receipt number: ${donation.receiptNumber}`,
    `Donation number: ${donation.donationNumber}`,
    `Donor: ${donation.donorName}`,
    `Amount: INR ${(donation.amountPaise / 100).toFixed(2)}`,
    `Payment method: ${donation.paymentMethod}`,
    ...(donation.transactionReference ? [`UTR/reference: ${donation.transactionReference}`] : []),
    `Donation date: ${pdfDate(donation.donationDate)}`,
    `Verification date: ${pdfDate(donation.verifiedAt)}`,
    `Receipt issue date: ${pdfDate(receiptIssuedAt)}`,
    `Purpose: ${donation.purpose}`,
    "",
    "Payment verified by the committee."
  ];
  const commands = ["BT", "/F1 12 Tf", "50 790 Td"];
  rows.forEach((row, index) => {
    if (index > 0) commands.push("0 -22 Td");
    commands.push(`(${pdfEscape(row)}) Tj`);
  });
  commands.push("ET");
  const stream = commands.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(document));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    document += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /ID [<${crypto.randomBytes(16).toString("hex")}><${crypto.randomBytes(16).toString("hex")}>] >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(document, "binary");
}

export async function ensureDonationReceiptPdf(donation) {
  if (donation.paymentStatus !== "VERIFIED") {
    const error = new Error("A receipt is available only after payment verification");
    error.statusCode = 409;
    error.code = "RECEIPT_PAYMENT_NOT_VERIFIED";
    throw error;
  }
  if (donation.receiptPdf?.length) return donation.receiptPdf;
  const receiptIssuedAt = donation.receiptIssuedAt || new Date();
  const pdf = createDonationReceiptPdf(donation, receiptIssuedAt);
  await Donation.updateOne(
    { _id: donation._id, paymentStatus: "VERIFIED", receiptPdf: { $exists: false } },
    { $set: { receiptPdf: pdf, receiptIssuedAt } }
  );
  const saved = await Donation.findById(donation._id).select("+receiptPdf");
  if (!saved?.receiptPdf?.length) {
    const error = new Error("Verified donation receipt could not be stored");
    error.code = "RECEIPT_PERSISTENCE_FAILED";
    throw error;
  }
  donation.receiptIssuedAt = saved.receiptIssuedAt;
  return saved.receiptPdf;
}

export async function emailDonationReceipt(donation, pdf, {
  allowStaleSendingRetry = false,
  sendEmail = sendTransactionalEmail
} = {}) {
  if (donation.paymentStatus !== "VERIFIED") {
    const error = new Error("A receipt email is available only after payment verification");
    error.statusCode = 409;
    error.code = "RECEIPT_PAYMENT_NOT_VERIFIED";
    throw error;
  }
  if (!["UPI", "BANK_TRANSFER"].includes(donation.paymentMethod)) {
    await Donation.updateOne({ _id: donation._id }, { $set: { receiptEmailStatus: "NOT_APPLICABLE" } });
    return "NOT_APPLICABLE";
  }
  let recipient = donation.donorEmail;
  if (!recipient && donation.donorUserId) {
    const user = await User.findById(donation.donorUserId).select("email");
    recipient = user?.email || null;
  }
  if (!recipient) {
    await Donation.updateOne({ _id: donation._id }, { $set: { receiptEmailStatus: "NOT_APPLICABLE" } });
    return "NOT_APPLICABLE";
  }

  const staleClaimBefore = new Date(Date.now() - 30 * 60 * 1000);
  const claimableStatuses = [{ receiptEmailStatus: { $in: ["PENDING", "FAILED"] } }];
  if (allowStaleSendingRetry) {
    claimableStatuses.push({
      receiptEmailStatus: "SENDING",
      receiptEmailClaimedAt: { $lt: staleClaimBefore }
    });
  }
  const claimed = await Donation.findOneAndUpdate(
    {
      _id: donation._id,
      paymentStatus: "VERIFIED",
      $or: claimableStatuses
    },
    { $set: { receiptEmailStatus: "SENDING", receiptEmailClaimedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!claimed) {
    const current = await Donation.findById(donation._id).select("receiptEmailStatus");
    return current?.receiptEmailStatus || "PENDING";
  }
  try {
    await sendEmail({
      to: recipient,
      subject: `Donation receipt ${donation.receiptNumber}`,
      text: `Thank you for your donation. Your verified receipt ${donation.receiptNumber} is attached.`,
      html: `<p>Thank you for your donation.</p><p>Your verified receipt <strong>${pdfEscape(donation.receiptNumber)}</strong> is attached.</p>`,
      attachments: [{
        filename: `${donation.receiptNumber}.pdf`,
        content: pdf,
        contentType: "application/pdf"
      }]
    });
    await Donation.updateOne(
      { _id: donation._id, receiptEmailStatus: "SENDING" },
      { $set: { receiptEmailStatus: "SENT", receiptEmailSentAt: new Date() } }
    );
    return "SENT";
  } catch (error) {
    await Donation.updateOne(
      { _id: donation._id, receiptEmailStatus: "SENDING" },
      { $set: { receiptEmailStatus: "FAILED" } }
    );
    console.error("Donation receipt email delivery failed", {
      stage: "donation.receipt.email",
      code: /^[A-Z0-9_]+$/.test(String(error?.code || "")) ? error.code : "EMAIL_DELIVERY_FAILED"
    });
    return "FAILED";
  }
}
