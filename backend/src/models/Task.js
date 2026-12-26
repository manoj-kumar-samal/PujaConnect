import mongoose from "mongoose";

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED", "CANCELLED"];

const taskSchema = new mongoose.Schema(
  {
    taskNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 3000, default: null },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: "Event", default: null },
    assignedTo: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    priority: { type: String, enum: TASK_PRIORITIES, default: "MEDIUM", required: true },
    status: { type: String, enum: TASK_STATUSES, default: "TODO", required: true },
    startDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    completionNotes: { type: String, trim: true, maxlength: 3000, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

taskSchema.pre("validate", function () {
  const ids = this.assignedTo.map((id) => id.toString());
  if (new Set(ids).size !== ids.length) this.invalidate("assignedTo", "Duplicate task assignments are not allowed");
  if (this.startDate && this.dueDate && this.dueDate < this.startDate) this.invalidate("dueDate", "Due date cannot be before start date");
});

taskSchema.index({ status: 1, priority: 1, dueDate: 1 });
taskSchema.index({ eventId: 1, status: 1 });
taskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });
taskSchema.index({ title: "text", taskNumber: "text" });

export const Task = mongoose.model("Task", taskSchema);
