import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { rateLimitKeyGenerator } from "../middleware/rateLimitKeyGenerator.js";
import {
  loginController,
  registerController,
  logoutController,
  meController,
  forgotPasswordController,
  resetPasswordController,
  changePasswordController,
  createAccountController,
  updateAccountController,
  listAccountsController,
  listAuditLogsController,
  updateLanguagePreferenceController,
  updateProfileController,
  uploadProfilePhotoController,
  removeProfilePhotoController,
  resendRegistrationOtpController,
  verifyRegistrationOtpController,
  updateEmailController,
  resendEmailVerificationController,
  verifyEmailController
} from "../controllers/auth.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import multer from "multer";

export const authRouter = Router();

const loginLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Try again later." }
});

const registerLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 100 : 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many registration attempts. Try again later." }
});

const registrationOtpLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 100 : 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many verification requests. Try again later." }
});

const resetLimiter = rateLimit({
  keyGenerator: rateLimitKeyGenerator,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many password reset attempts. Try again later." }
});

const profileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});

authRouter.post("/login", loginLimiter, loginController);
authRouter.post("/register", registerLimiter, registerController);
authRouter.post("/register/resend-otp", registrationOtpLimiter, resendRegistrationOtpController);
authRouter.post("/register/verify-otp", registrationOtpLimiter, verifyRegistrationOtpController);
authRouter.post("/verify-email", verifyEmailController);
authRouter.post("/logout", logoutController);
authRouter.get("/me", authenticate, meController);
authRouter.patch("/me/profile", authenticate, updateProfileController);
authRouter.patch("/me/email", authenticate, updateEmailController);
authRouter.post("/me/email/resend-verification", authenticate, resendEmailVerificationController);
authRouter.post("/me/profile-photo", authenticate, profileUpload.single("photo"), uploadProfilePhotoController);
authRouter.delete("/me/profile-photo", authenticate, removeProfilePhotoController);
authRouter.patch("/me/language", authenticate, updateLanguagePreferenceController);
authRouter.post("/forgot-password", resetLimiter, forgotPasswordController);
authRouter.post("/reset-password", resetLimiter, resetPasswordController);
authRouter.post("/change-password", authenticate, changePasswordController);
authRouter.post("/accounts", authenticate, authorize("ADMIN"), createAccountController);
authRouter.patch("/accounts/:userId", authenticate, authorize("ADMIN"), updateAccountController);
authRouter.get("/accounts", authenticate, authorize("ADMIN"), listAccountsController);
authRouter.get("/audit-logs", authenticate, authorize("ADMIN"), listAuditLogsController);
