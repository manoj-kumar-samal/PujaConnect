import mongoose from "mongoose";

const expenseCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  sequence: { type: Number, required: true, default: 0 }
});

export const ExpenseCounter = mongoose.model("ExpenseCounter", expenseCounterSchema);
