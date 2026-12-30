import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate, optionalAuthenticate, authorizePermissions, authorize } from "../middleware/auth.middleware.js";
import { rateLimitKeyGenerator } from "../middleware/rateLimitKeyGenerator.js";
import {
  activateBankAccount,
  createBankAccount,
  deactivateBankAccount,
  getActiveBankAccount,
  listBankAccounts,
  updateBankAccount
} from "../controllers/bankAccount.controller.js";
import {
  listDonations,
  getDonation,
  createDonation,
  updateDonation,
  deleteDonation,
  verifyDonation,
  rejectDonation,
  getDonationReceipt,
  getDonationHistory,
  getDonationStats,
  submitPublicUpiDonation,
  submitPublicDonation,
  getMyDonations,
  getDonationReceiptPdf,
  retryDonationReceipt
} from "../controllers/donation.controller.js";
import {
  activateUpiSettings,
  createUpiSettings,
  deactivateUpiSettings,
  getActiveUpiSettings,
  listUpiSettings,
  updateUpiSettings
} from "../controllers/upiSettings.controller.js";

export const donationRouter = Router();
const publicUpiLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many public donation submissions. Try again later." }
});
donationRouter.post("/public/upi", publicUpiLimiter, optionalAuthenticate, submitPublicUpiDonation);
donationRouter.get("/public/bank-account", getActiveBankAccount);
donationRouter.get("/public/upi-settings", getActiveUpiSettings);
donationRouter.post("/public", publicUpiLimiter, optionalAuthenticate, submitPublicDonation);
donationRouter.use(authenticate);

donationRouter.get("/mine", getMyDonations);
donationRouter.get("/upi-settings", authorize("ADMIN"), listUpiSettings);
donationRouter.post("/upi-settings", authorize("ADMIN"), createUpiSettings);
donationRouter.patch("/upi-settings/:id", authorize("ADMIN"), updateUpiSettings);
donationRouter.post("/upi-settings/:id/activate", authorize("ADMIN"), activateUpiSettings);
donationRouter.post("/upi-settings/:id/deactivate", authorize("ADMIN"), deactivateUpiSettings);
donationRouter.get("/bank-accounts", authorizePermissions("committee.bank_accounts.manage"), listBankAccounts);
donationRouter.post("/bank-accounts", authorizePermissions("committee.bank_accounts.manage"), createBankAccount);
donationRouter.patch("/bank-accounts/:id", authorizePermissions("committee.bank_accounts.manage"), updateBankAccount);
donationRouter.post("/bank-accounts/:id/activate", authorizePermissions("committee.bank_accounts.manage"), activateBankAccount);
donationRouter.post("/bank-accounts/:id/deactivate", authorizePermissions("committee.bank_accounts.manage"), deactivateBankAccount);
donationRouter.get("/stats", authorizePermissions("donations.view"), getDonationStats);
donationRouter.get("/:id/receipt", authorizePermissions("donations.view"), getDonationReceipt);
donationRouter.get("/:id/receipt.pdf", getDonationReceiptPdf);
donationRouter.post("/:id/receipt/retry", authorizePermissions("donations.verify"), retryDonationReceipt);
donationRouter.get("/:id/history", authorizePermissions("donations.view"), getDonationHistory);
donationRouter.patch("/:id/verify", authorizePermissions("donations.verify"), verifyDonation);
donationRouter.patch("/:id/reject", authorizePermissions("donations.verify"), rejectDonation);
donationRouter.get("/:id", authorizePermissions("donations.view"), getDonation);
donationRouter.patch("/:id", authorizePermissions("donations.manage"), updateDonation);
donationRouter.delete("/:id", authorizePermissions("donations.manage"), deleteDonation);
donationRouter.get("/", authorizePermissions("donations.view"), listDonations);
donationRouter.post("/", authorizePermissions("donations.create"), createDonation);
