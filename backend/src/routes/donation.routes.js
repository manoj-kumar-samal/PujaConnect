import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import { rateLimitKeyGenerator } from "../middleware/rateLimitKeyGenerator.js";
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
  submitPublicUpiDonation
} from "../controllers/donation.controller.js";

export const donationRouter = Router();
const publicUpiLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many public donation submissions. Try again later." }
});
donationRouter.post("/public/upi", publicUpiLimiter, submitPublicUpiDonation);
donationRouter.use(authenticate);

donationRouter.get("/stats", authorizePermissions("donations.view"), getDonationStats);
donationRouter.get("/:id/receipt", authorizePermissions("donations.view"), getDonationReceipt);
donationRouter.get("/:id/history", authorizePermissions("donations.view"), getDonationHistory);
donationRouter.patch("/:id/verify", authorizePermissions("donations.verify"), verifyDonation);
donationRouter.patch("/:id/reject", authorizePermissions("donations.verify"), rejectDonation);
donationRouter.get("/:id", authorizePermissions("donations.view"), getDonation);
donationRouter.patch("/:id", authorizePermissions("donations.manage"), updateDonation);
donationRouter.delete("/:id", authorizePermissions("donations.manage"), deleteDonation);
donationRouter.get("/", authorizePermissions("donations.view"), listDonations);
donationRouter.post("/", authorizePermissions("donations.create"), createDonation);
