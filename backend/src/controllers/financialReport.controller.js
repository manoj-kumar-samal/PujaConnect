import { z } from "zod";
import {
  validateReportQuery,
  getFinancialSummary,
  getMonthlyFinancialReport,
  getCategoryExpenseReport,
  getPaymentMethodDonationReport,
  getDonationReport,
  getExpenseReport
} from "../services/financialReport.service.js";

function isAdminTreasurer(role) {
  return role === "ADMIN" || role === "TREASURER";
}
function validateQuery(req) {
  return validateReportQuery(req.query);
}
function csvEscape(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function paiseToRupees(paise) {
  const rupees = Number(paise || 0) / 100;
  return rupees.toFixed(2);
}

function pdfEscape(value) {
  return String(value || "").replace(/([\\()])/g, "\\$1").replace(/[^\x20-\x7E]/g, "?");
}

function buildSimplePdf(lines) {
  const pageWidth = 595;
  const pageHeight = 842;
  const content = [
    "BT",
    "/F1 10 Tf",
    "50 790 Td",
    "16 TL"
  ];
  lines.forEach((line, index) => {
    if (index > 0) content.push("T*");
    content.push(`(${pdfEscape(line).slice(0, 180)}) Tj`);
  });
  content.push("ET");
  const stream = content.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let index = 1; index <= objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

function xmlEscape(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function financialSummaryReport(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER", "SECRETARY"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Financial reports are restricted" });
    }
    const query = validateQuery(req);
    const summary = await getFinancialSummary(query);
    res.json({ success: true, data: { summary } });
  } catch (error) { next(error); }
}

export async function monthlyFinancialReport(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER", "SECRETARY"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Financial reports are restricted" });
    }
    const query = validateQuery(req);
    const months = await getMonthlyFinancialReport(query);
    res.json({ success: true, data: { months } });
  } catch (error) { next(error); }
}

export async function categoryExpenseReport(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER", "SECRETARY"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Financial reports are restricted" });
    }
    const query = validateQuery(req);
    const categories = await getCategoryExpenseReport(query);
    res.json({ success: true, data: { categories } });
  } catch (error) { next(error); }
}

export async function paymentMethodDonationReport(req, res, next) {
  try {
    if (!isAdminTreasurer(req.user.role)) {
      return res.status(403).json({ success: false, message: "Donation reports are restricted" });
    }
    const query = validateQuery(req);
    const methods = await getPaymentMethodDonationReport(query);
    res.json({ success: true, data: { paymentMethods: methods } });
  } catch (error) { next(error); }
}

export async function donationFinancialReport(req, res, next) {
  try {
    if (!isAdminTreasurer(req.user.role)) return res.status(403).json({ success: false, message: "Donation reports are restricted" });
    const query = validateQuery(req);
    const donations = await getDonationReport(query);
    res.json({ success: true, data: { donations } });
  } catch (error) { next(error); }
}

export async function expenseFinancialReport(req, res, next) {
  try {
    if (!isAdminTreasurer(req.user.role)) return res.status(403).json({ success: false, message: "Expense reports are restricted" });
    const query = validateQuery(req);
    const expenses = await getExpenseReport(query);
    res.json({ success: true, data: { expenses } });
  } catch (error) { next(error); }
}

export async function exportFinancialCsv(req, res, next) {
  try {
    if (!["ADMIN", "TREASURER", "SECRETARY"].includes(req.user.role)) return res.status(403).json({ success: false, message: "Financial exports are restricted" });
    const query = validateQuery(req);
    const type = z.enum(["donations", "expenses", "category-expenses", "payment-method-donations"]).safeParse(req.query.type || "donations");
    if (!type.success) return res.status(400).json({ success: false, message: "Invalid export type" });
    const format = z.enum(["csv", "xls", "pdf"]).safeParse(req.query.format || "csv");
    if (!format.success) return res.status(400).json({ success: false, message: "Invalid export format" });

    let header = [];
    let rows = [];
    if (type.data === "donations") {
      header = ["Donation number", "Receipt number", "Donor name", "Amount (₹)", "Payment method", "Transaction/reference ID", "Verification status", "Donation date"];
      const donations = await getDonationReport(query);
      rows = donations.map((item) => [
        item.donationNumber,
        item.receiptNumber,
        item.donorName,
        paiseToRupees(item.amountPaise),
        item.paymentMethod,
        item.transactionReference,
        item.verificationStatus,
        item.donationDate?.toISOString() || ""
      ]);
    } else if (type.data === "expenses") {
      header = ["Expense number", "Title", "Category", "Amount paise", "Paid paise", "Payment status", "Expense date"];
      const expenses = await getExpenseReport(query);
      rows = expenses.map((item) => [
        item.expenseNumber,
        item.title,
        item.category,
        item.amountPaise,
        item.paidAmountPaise,
        item.paymentStatus,
        item.expenseDate?.toISOString() || ""
      ]);
    } else if (type.data === "category-expenses") {
      header = ["Category", "Total paise", "Paid paise", "Outstanding paise", "Transaction count"];
      const categories = await getCategoryExpenseReport(query);
      rows = categories.map((item) => [item.category, item.totalPaise, item.paidPaise, item.outstandingPaise, item.count]);
    } else {
      header = ["Payment method", "Total paise", "Transaction count"];
      const methods = await getPaymentMethodDonationReport(query);
      rows = methods.map((item) => [item.paymentMethod, item.totalPaise, item.count]);
    }

    if (format.data === "xls") {
      const xmlRows = [
        '<?xml version="1.0"?>',
        '<?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
        "<Worksheet ss:Name=\"Report\"><Table>",
        `<Row>${header.map((value) => `<Cell><Data ss:Type="String">${xmlEscape(value)}</Data></Cell>`).join("")}</Row>`,
        ...rows.map((row) => `<Row>${row.map((value) => `<Cell><Data ss:Type="String">${xmlEscape(value)}</Data></Cell>`).join("")}</Row>`),
        "</Table></Worksheet></Workbook>"
      ].join("\r\n");
      res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="financial-${type.data}.xls"`);
      return res.status(200).send(xmlRows);
    }
    if (format.data === "pdf") {
      const summary = type.data === "donations" ? await getFinancialSummary(query) : null;
      const pdfLines = [
        "PujaConnect - Donation Report",
        ...(summary ? [
          `Total donations: ${(summary.totalDonationCount || 0)} (${summary.totalDonationsPaise || 0} paise)`,
          `Total verified amount: ${summary.totalVerifiedDonationsPaise || 0} paise`
        ] : []),
        "",
        header.join(" | ")
      ];
      rows.forEach((row) => pdfLines.push(row.join(" | ")));
      const pdf = buildSimplePdf(pdfLines);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="financial-${type.data}.pdf"`);
      return res.status(200).send(pdf);
    }
    const csv = [header.map(csvEscape).join(","), ...rows.map((row) => row.map(csvEscape).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="financial-${type.data}.csv"`);
    return res.status(200).send(csv);
  } catch (error) { next(error); }
}
