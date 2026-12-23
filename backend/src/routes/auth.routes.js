import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  loginController,
  logoutController,
  meController,
  forgotPasswordController,
  resetPasswordController,
  changePasswordController,
  createAccountController,
  updateAccountController,
  listAccountsController,
  listAuditLogsController
} from "../controllers/auth.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Try again later." }
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many password reset attempts. Try again later." }
});

authRouter.post("/login", loginLimiter, loginController);
authRouter.post("/logout", logoutController);
authRouter.get("/me", authenticate, meController);
authRouter.post("/forgot-password", resetLimiter, forgotPasswordController);
authRouter.post("/reset-password", resetLimiter, resetPasswordController);
authRouter.post("/change-password", authenticate, changePasswordController);
authRouter.post("/accounts", authenticate, authorize("ADMIN"), createAccountController);
authRouter.patch("/accounts/:userId", authenticate, authorize("ADMIN"), updateAccountController);
authRouter.get("/accounts", authenticate, authorize("ADMIN"), listAccountsController);
authRouter.get("/audit-logs", authenticate, authorize("ADMIN"), listAuditLogsController);
