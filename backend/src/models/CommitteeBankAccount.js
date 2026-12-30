import mongoose from "mongoose";

const committeeBankAccountSchema = new mongoose.Schema(
  {
    accountHolderName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    bankName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    accountNumber: { type: String, required: true, trim: true, minlength: 6, maxlength: 34 },
    ifscCode: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z]{4}0[A-Z0-9]{6}$/ },
    branchName: { type: String, trim: true, maxlength: 120, default: null },
    isActive: { type: Boolean, default: false, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

committeeBankAccountSchema.index(
  { isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);

export const CommitteeBankAccount = mongoose.model("CommitteeBankAccount", committeeBankAccountSchema);
