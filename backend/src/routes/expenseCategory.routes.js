import { Router } from "express";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import { listExpenseCategories, createExpenseCategory, updateExpenseCategory, changeExpenseCategoryStatus } from "../controllers/expenseCategory.controller.js";

export const expenseCategoryRouter = Router();
expenseCategoryRouter.use(authenticate);
expenseCategoryRouter.get("/", authorizePermissions("expenseCategories.view"), listExpenseCategories);
expenseCategoryRouter.post("/", authorizePermissions("expenseCategories.manage"), createExpenseCategory);
expenseCategoryRouter.patch("/:id", authorizePermissions("expenseCategories.manage"), updateExpenseCategory);
expenseCategoryRouter.patch("/:id/status", authorizePermissions("expenseCategories.manage"), changeExpenseCategoryStatus);
