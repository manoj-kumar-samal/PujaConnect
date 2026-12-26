import { Router } from "express";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import {
  listExpenses,
  getExpense,
  createExpense,
  updateExpense,
  deleteExpense,
  recordExpensePayment,
  getExpenseHistory,
  getExpenseStats
} from "../controllers/expense.controller.js";

export const expenseRouter = Router();
expenseRouter.use(authenticate);

expenseRouter.get("/stats", authorizePermissions("expenses.view"), getExpenseStats);
expenseRouter.get("/:id/history", authorizePermissions("expenses.view"), getExpenseHistory);
expenseRouter.patch("/:id/payment", authorizePermissions("expenses.manage"), recordExpensePayment);
expenseRouter.get("/:id", authorizePermissions("expenses.view"), getExpense);
expenseRouter.patch("/:id", authorizePermissions("expenses.manage"), updateExpense);
expenseRouter.delete("/:id", authorizePermissions("expenses.manage"), deleteExpense);
expenseRouter.get("/", authorizePermissions("expenses.view"), listExpenses);
expenseRouter.post("/", authorizePermissions("expenses.manage"), createExpense);
