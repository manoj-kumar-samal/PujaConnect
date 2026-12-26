import mongoose from "mongoose";

export const EVENT_TYPES = ["PUJA", "CULTURAL", "MEETING", "PREPARATION", "OTHER"];
export const EVENT_STATUSES = ["DRAFT", "PUBLISHED", "COMPLETED", "CANCELLED"];

const eventSchema = new mongoose.Schema(
  {
    eventNumber: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 3000, default: null },
    eventType: { type: String, enum: EVENT_TYPES, required: true },
    startDateTime: { type: Date, required: true },
    endDateTime: { type: Date, required: true },
    venue: { type: String, trim: true, maxlength: 200, default: null },
    address: { type: String, trim: true, maxlength: 500, default: null },
    status: { type: String, enum: EVENT_STATUSES, default: "DRAFT", required: true },
    isPublic: { type: Boolean, default: false, required: true },
    coverImageUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
      validate: { validator: (value) => !value || /^https:\/\/[^/]+/i.test(value), message: "Cover image URL must use HTTPS" }
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

eventSchema.pre("validate", function () {
  if (this.endDateTime && this.startDateTime && this.endDateTime <= this.startDateTime) {
    this.invalidate("endDateTime", "End date and time must be later than start date and time");
  }
});

eventSchema.index({ status: 1, isPublic: 1, startDateTime: 1 });
eventSchema.index({ eventType: 1, startDateTime: 1 });
eventSchema.index({ title: "text", venue: "text", eventNumber: "text" });

export const Event = mongoose.model("Event", eventSchema);
