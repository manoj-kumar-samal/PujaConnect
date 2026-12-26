import mongoose from "mongoose";

export const ANNOUNCEMENT_PRIORITIES = ["NORMAL", "IMPORTANT", "URGENT"];
export const ANNOUNCEMENT_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"];
export const ANNOUNCEMENT_AUDIENCES = ["ALL", "ROLES", "INDIVIDUALS"];
export const USER_ROLES_FOR_AUDIENCE = ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"];

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 180 },
    summary: { type: String, trim: true, maxlength: 500, default: null },
    titleOr: { type: String, trim: true, maxlength: 160, default: null },
    summaryOr: { type: String, trim: true, maxlength: 500, default: null },
    contentOr: { type: String, trim: true, maxlength: 10000, default: null },
    content: { type: String, required: true, trim: true, minlength: 1, maxlength: 10000 },
    category: { type: String, required: true, trim: true, maxlength: 100 },
    priority: { type: String, enum: ANNOUNCEMENT_PRIORITIES, default: "NORMAL", required: true },
    status: { type: String, enum: ANNOUNCEMENT_STATUSES, default: "DRAFT", required: true },
    audienceType: { type: String, enum: ANNOUNCEMENT_AUDIENCES, required: true },
    audienceRoles: [{ type: String, enum: USER_ROLES_FOR_AUDIENCE }],
    audienceUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    publishedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    archivedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

announcementSchema.pre("validate", function () {
  if (this.audienceType === "ROLES" && (!this.audienceRoles || this.audienceRoles.length === 0)) {
    this.invalidate("audienceRoles", "At least one audience role is required");
  }
  if (this.audienceType === "INDIVIDUALS" && (!this.audienceUsers || this.audienceUsers.length === 0)) {
    this.invalidate("audienceUsers", "At least one audience user is required");
  }
  if (this.audienceType === "ALL" && (this.audienceRoles?.length || this.audienceUsers?.length)) {
    this.invalidate("audienceType", "ALL audience cannot include selected roles or users");
  }
});

announcementSchema.index({ status: 1, publishedAt: -1, expiresAt: 1 });
announcementSchema.index({ audienceType: 1, audienceRoles: 1 });
announcementSchema.index({ audienceUsers: 1 });
announcementSchema.index({ title: "text", summary: "text", content: "text" });

export const Announcement = mongoose.model("Announcement", announcementSchema);
