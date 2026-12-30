import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("public header keeps only public navigation", () => {
  const header = fs.readFileSync(new URL("../src/components/public/PublicHeader.jsx", import.meta.url), "utf8");
  assert.equal(header.includes("dashboardLinks"), false);
  assert.equal(header.includes('"dashboard.nav.members"'), false);
});

test("financial UI hides unauthorized create and management actions", () => {
  const donations = fs.readFileSync(new URL("../src/app/dashboard/donations/page.jsx", import.meta.url), "utf8");
  const expenses = fs.readFileSync(new URL("../src/app/dashboard/expenses/page.jsx", import.meta.url), "utf8");
  const categories = fs.readFileSync(new URL("../src/app/dashboard/expenses/categories/page.jsx", import.meta.url), "utf8");
  const reports = fs.readFileSync(new URL("../src/app/dashboard/reports/financial/page.jsx", import.meta.url), "utf8");
  assert.equal(donations.includes('["ADMIN", "TREASURER"].includes(user?.role)'), true);
  assert.equal(expenses.includes('["ADMIN", "TREASURER"].includes(user?.role)'), true);
  assert.equal(categories.includes('["ADMIN", "TREASURER"].includes(user?.role)'), true);
  assert.equal(reports.includes('["ADMIN", "TREASURER"].includes(user?.role)'), true);
});

test("create expense and donation forms use simplified fields", () => {
  const expense = fs.readFileSync(new URL("../src/app/dashboard/expenses/new/page.jsx", import.meta.url), "utf8");
  const donation = fs.readFileSync(new URL("../src/app/dashboard/donations/new/page.jsx", import.meta.url), "utf8");
  assert.equal(expense.includes('id="vendor"'), false);
  assert.equal(expense.includes('id="invoiceNumber"'), false);
  assert.equal(expense.includes('id="receiptUrl"'), false);
  assert.equal(expense.includes('id="transactionReference"'), false);
  assert.equal(donation.includes('id="transactionReference"'), true);
  assert.equal(donation.includes('id="notes"'), false);
});

test("public donations keep UPI app actions without donation submission and show informational bank details", () => {
  const form = fs.readFileSync(new URL("../src/components/public/DonationForm.jsx", import.meta.url), "utf8");
  const page = fs.readFileSync(new URL("../src/components/public/DonatePageContent.jsx", import.meta.url), "utf8");
  assert.match(form, /upi:\/\/pay\?/);
  assert.match(form, /BANK_TRANSFER/);
  assert.match(form, /publicBankAccount/);
  assert.match(form, /publicUpiSettings\(\)/);
  assert.match(form, /encodeURIComponent\(upiId\)/);
  assert.match(form, /encodeURIComponent\(payeeName\)/);
  assert.match(form, /id="donor-name"/);
  assert.match(form, /id="donor-amount"/);
  assert.match(form, /value="GENERAL"/);
  assert.doesNotMatch(form, /transactionReference|transaction-reference|Transaction reference/);
  assert.doesNotMatch(form, /publicSubmit\(|onSubmit=|type="submit"|Submit donation/);
  assert.match(form, /Open UPI app/);
  assert.match(form, /Copy UPI ID/);
  assert.match(form, /bankAccount\.accountHolderName/);
  assert.match(form, /bankAccount\.bankName/);
  assert.match(form, /bankAccount\.accountNumber/);
  assert.match(form, /bankAccount\.ifscCode/);
  assert.match(form, /bankAccount\.branchName/);
  assert.match(form, /Copy bank details/);
  assert.match(form, /navigator\.clipboard\.writeText\(details\)/);
  assert.match(form, /Transfer your donation using PhonePe or any banking app\./);
  assert.doesNotMatch(form, /bankAccountId|bankAccountUpdatedAt/);
  assert.doesNotMatch(form, /Submit Bank Transfer|type=["']file["']|type=["']checkbox["']/i);
  assert.doesNotMatch(form, /committee-upi-qr|qrMissing|Treasurer-authorized UPI QR/i);
  assert.doesNotMatch(page, /Scan the displayed Treasurer-authorized QR/i);
});

test("cash receipt confirmation and Admin-only bank account settings are present", () => {
  const donationForm = fs.readFileSync(new URL("../src/app/dashboard/donations/new/page.jsx", import.meta.url), "utf8");
  const bankSettings = fs.readFileSync(new URL("../src/app/dashboard/bank-accounts/page.jsx", import.meta.url), "utf8");
  assert.match(donationForm, /cashReceivedConfirmed/);
  assert.doesNotMatch(donationForm, /<option>\{tUi\("ONLINE"\)\}<\/option>/);
  assert.match(bankSettings, /user\?\.role !== "ADMIN"/);
});

test("UPI settings are Admin-only and public UPI details are loaded dynamically", () => {
  const upiSettings = fs.readFileSync(new URL("../src/app/dashboard/upi-settings/page.jsx", import.meta.url), "utf8");
  const form = fs.readFileSync(new URL("../src/components/public/DonationForm.jsx", import.meta.url), "utf8");
  assert.match(upiSettings, /user\?\.role !== "ADMIN"/);
  assert.match(form, /publicUpiSettings\(\)/);
  assert.match(form, /encodeURIComponent\(upiId\)/);
  assert.match(form, /encodeURIComponent\(payeeName\)/);
  assert.match(form, /upiSettings && Number\.isFinite\(amountNumber\)/);
  assert.doesNotMatch(form, /7205086229-2@ibl|MANOJ KUMAR SAHOO/);
});

test("expense UI has no approve or reject workflow", () => {
  const list = fs.readFileSync(new URL("../src/app/dashboard/expenses/page.jsx", import.meta.url), "utf8");
  const details = fs.readFileSync(new URL("../src/app/dashboard/expenses/[id]/page.jsx", import.meta.url), "utf8");
  const service = fs.readFileSync(new URL("../src/services/expenseService.js", import.meta.url), "utf8");
  assert.doesNotMatch(list, /approvalStatus|approveExpense|rejectExpense|Pending approvals/);
  assert.doesNotMatch(details, /approvalStatus|approveExpense|rejectExpense|Approve|Reject/);
  assert.doesNotMatch(service, /\/approve|\/reject/);
});

test("donation report UI only exposes CSV download", () => {
  const reports = fs.readFileSync(new URL("../src/app/dashboard/reports/financial/page.jsx", import.meta.url), "utf8");
  assert.equal(reports.includes('download("donations", "xls")'), false);
  assert.equal(reports.includes('download("donations", "pdf")'), false);
  assert.equal(reports.includes('download("donations")'), true);
});
