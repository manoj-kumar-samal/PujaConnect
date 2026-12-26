import { Router } from "express";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import {
  financialSummaryReport,
  monthlyFinancialReport,
  categoryExpenseReport,
  paymentMethodDonationReport,
  donationFinancialReport,
  expenseFinancialReport,
  exportFinancialCsv
} from "../controllers/financialReport.controller.js";

export const financialReportRouter = Router();
financialReportRouter.use(authenticate);
financialReportRouter.get("/summary", authorizePermissions("reports.financial.view"), financialSummaryReport);
financialReportRouter.get("/monthly", authorizePermissions("reports.financial.view"), monthlyFinancialReport);
financialReportRouter.get("/categories", authorizePermissions("reports.financial.view"), categoryExpenseReport);
financialReportRouter.get("/payment-methods", authorizePermissions("reports.financial.view"), paymentMethodDonationReport);
financialReportRouter.get("/donations", authorizePermissions("reports.financial.view"), donationFinancialReport);
financialReportRouter.get("/expenses", authorizePermissions("reports.financial.view"), expenseFinancialReport);
financialReportRouter.get("/export", authorizePermissions("reports.financial.export"), exportFinancialCsv);
