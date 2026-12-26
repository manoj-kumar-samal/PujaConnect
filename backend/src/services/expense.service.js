import { Expense } from "../models/Expense.js";
import { ExpenseCounter } from "../models/ExpenseCounter.js";
import { AuditLog } from "../models/AuditLog.js";

export async function generateExpenseNumber(expenseDate = new Date()) {
  const year = new Date(expenseDate).getUTCFullYear();
  const key = `expense:${year}`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const counter = await ExpenseCounter.findOneAndUpdate(
      { _id: key },
      { $inc: { sequence: 1 } },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );
    const expenseNumber = `EXP-${year}-${String(counter.sequence).padStart(4, "0")}`;
    if (!(await Expense.exists({ expenseNumber }))) return expenseNumber;
  }
  throw new Error("Unable to allocate a unique expense number");
}

export async function recordExpenseAudit(actor, action, entity, details = {}, targetId = null) {
  await AuditLog.create({
    action,
    actorId: actor._id,
    targetId,
    details: {
      entityType: "Expense",
      expenseId: entity._id.toString(),
      expenseNumber: entity.expenseNumber,
      ...details
    },
    ipAddress: null
  });
}
