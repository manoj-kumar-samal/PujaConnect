import { z } from "zod";
import mongoose from "mongoose";
import { Member, MEMBERSHIP_STATUSES } from "../models/Member.js";
import { User } from "../models/User.js";
import { AuditLog } from "../models/AuditLog.js";
import { generateMembershipNumber, auditMemberChange } from "../services/member.service.js";

const phoneSchema = z.string().trim().min(10).max(20).regex(/^\+?[0-9][0-9\s()-]*$/, "Invalid phone number");
const baseFields = {
  fullName: z.string().trim().min(2).max(100),
  phone: phoneSchema,
  email: z.union([z.string().email().trim().toLowerCase(), z.literal("")]).optional().transform((v) => v || null),
  address: z.string().trim().min(5).max(500),
  profilePhotoUrl: z.union([
    z.string().url().startsWith("https://"),
    z.string().regex(/^\/uploads\/profiles\/[^/]+$/),
    z.literal("")
  ]).optional().transform((v) => v || null),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]).optional(),
  dateOfBirth: z.coerce.date().optional(),
  joiningDate: z.coerce.date().optional(),
  emergencyContactName: z.string().trim().max(100).optional().or(z.literal("")).transform((v) => v || null),
  emergencyContactPhone: z.union([phoneSchema, z.literal("")]).optional().transform((v) => v || null),
  notes: z.string().trim().max(2000).optional().or(z.literal("")).transform((v) => v || null)
};

const createSchema = z.object({
  ...baseFields,
  fullName: baseFields.fullName,
  phone: baseFields.phone,
  address: baseFields.address,
  joiningDate: baseFields.joiningDate.default(() => new Date())
});
const updateSchema = z.object({
  ...baseFields,
  status: z.enum(MEMBERSHIP_STATUSES).optional(),
  linkedUserId: z.union([z.string().regex(/^[0-9a-fA-F]{24}$/), z.literal(""), z.null()]).optional(),
  membershipNumber: z.string().trim().toUpperCase().regex(/^BC-[0-9]{4}-[0-9]{4,}$/, "Invalid membership number").optional()
}).strict();

function validate(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const error = new Error("Invalid request");
    error.statusCode = 400;
    error.details = result.error.flatten();
    throw error;
  }
  return result.data;
}

function duplicateError(error) {
  if (error?.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || "field";
    const e = new Error(`Duplicate ${field}`);
    e.statusCode = 409;
    return e;
  }
  return error;
}

function canViewPrivate(req) {
  return req.user.role === "ADMIN" || req.user.role === "SECRETARY";
}

function canViewOwnPrivate(req, member) {
  if (req.user.role !== "MEMBER") return false;
  const linkedUserId = member.linkedUserId?._id || member.linkedUserId;
  return linkedUserId?.toString() === req.user._id.toString();
}

function virtualMember(user) {
  return {
    _id: user._id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone || null,
    address: null,
    joiningDate: user.createdAt,
    status: user.accountStatus === "ACTIVE" ? "ACTIVE" : "INACTIVE",
    role: user.role,
    membershipNumber: null,
    linkedUserId: {
      _id: user._id,
      role: user.role,
      accountStatus: user.accountStatus
    },
    createdAt: user.createdAt
  };
}

function compareMembers(left, right, sort) {
  const descending = sort.startsWith("-");
  const field = descending ? sort.slice(1) : sort;
  const leftValue = left[field] ?? left._doc?.[field];
  const rightValue = right[field] ?? right._doc?.[field];
  if (leftValue == null && rightValue == null) return 0;
  if (leftValue == null) return descending ? -1 : 1;
  if (rightValue == null) return descending ? 1 : -1;
  const comparison = leftValue instanceof Date || rightValue instanceof Date
    ? new Date(leftValue).getTime() - new Date(rightValue).getTime()
    : String(leftValue).localeCompare(String(rightValue));
  return descending ? -comparison : comparison;
}

function serializeMember(member, req) {
  const obj = member.toObject ? member.toObject() : { ...member };
  delete obj.membershipCategory;
  const linkedUser = obj.linkedUserId?.role
    ? obj.linkedUserId
    : obj.role
      ? { role: obj.role }
      : null;
  obj.role = linkedUser?.role || null;
  const viewPrivate = canViewPrivate(req) || canViewOwnPrivate(req, member);
  if (!viewPrivate) {
    delete obj.emergencyContactName;
    delete obj.emergencyContactPhone;
    delete obj.notes;
    delete obj.dateOfBirth;
    delete obj.email;
    if (req.user.role !== "TREASURER") delete obj.phone;
    delete obj.address;
  }
  if (req.user.role === "TREASURER") {
    return {
      id: obj._id,
      fullName: obj.fullName,
      membershipNumber: obj.membershipNumber,
      phone: obj.phone,
      role: obj.role,
      status: obj.status,
      joiningDate: obj.joiningDate,
      profilePhotoUrl: obj.profilePhotoUrl
    };
  }
  obj.id = obj._id;
  delete obj._id;
  delete obj.__v;
  if (obj.linkedUserId) {
    const linkedUser = obj.linkedUserId;
    obj.linkedAccount = {
      linked: true,
      userId: linkedUser._id || linkedUser,
      role: linkedUser.role || null,
      accountStatus: linkedUser.accountStatus || null
    };
  } else obj.linkedAccount = { linked: false };
  delete obj.linkedUserId;
  delete obj.createdBy;
  delete obj.updatedBy;
  return obj;
}

export async function publicMembers(req, res, next) {
  try {
    const [members, users] = await Promise.all([
      Member.find({ status: "ACTIVE" })
        .populate("linkedUserId", "fullName profilePhotoUrl role accountStatus")
        .sort({ fullName: 1 })
        .lean(),
      User.find({ accountStatus: "ACTIVE" })
        .select("fullName profilePhotoUrl role accountStatus")
        .sort({ fullName: 1 })
        .lean()
    ]);

    const linkedIds = new Set();
    const publicMembers = [];
    const publicRoles = new Set(["SECRETARY", "TREASURER", "MEMBER"]);
    for (const member of members) {
      if (member.linkedUserId) {
        if (member.linkedUserId.accountStatus !== "ACTIVE") continue;
        const user = member.linkedUserId;
        if (!publicRoles.has(user.role)) continue;
        linkedIds.add(user._id.toString());
        publicMembers.push({
          id: user._id.toString(),
          fullName: member.fullName || user.fullName,
          role: user.role,
          profilePhotoUrl: member.profilePhotoUrl || user.profilePhotoUrl || null
        });
      } else {
        publicMembers.push({
          id: member._id.toString(),
          fullName: member.fullName,
          role: "MEMBER",
          profilePhotoUrl: member.profilePhotoUrl || null
        });
      }
    }

    for (const user of users) {
      if (linkedIds.has(user._id.toString())) continue;
      if (!publicRoles.has(user.role)) continue;
      publicMembers.push({
        id: user._id.toString(),
        fullName: user.fullName,
        role: user.role,
        profilePhotoUrl: user.profilePhotoUrl || null
      });
    }

    const roleOrder = { SECRETARY: 0, TREASURER: 1, MEMBER: 2 };
    publicMembers.sort((left, right) => {
      const roleDifference = (roleOrder[left.role] ?? 99) - (roleOrder[right.role] ?? 99);
      return roleDifference || left.fullName.localeCompare(right.fullName);
    });

    res.json({ success: true, data: { members: publicMembers } });
  } catch (error) { next(error); }
}

async function ownMember(req) {
  return Member.findOne({ linkedUserId: req.user._id });
}

export async function listMembers(req, res, next) {
  try {
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      status: z.enum(MEMBERSHIP_STATUSES).optional(),
      sort: z.enum(["fullName", "-fullName", "joiningDate", "-joiningDate", "membershipNumber", "-membershipNumber", "createdAt", "-createdAt"]).default("-createdAt")
    }).safeParse(req.query);
    if (!query.success) {
      const error = new Error("Invalid query parameters");
      error.statusCode = 400;
      error.details = query.error.flatten();
      throw error;
    }
    const q = query.data;
    const filter = {};
    const userFilter = { role: "MEMBER" };
    if (q.status) {
      filter.status = q.status;
      if (q.status === "ACTIVE") userFilter.accountStatus = "ACTIVE";
      else if (q.status === "INACTIVE") userFilter.accountStatus = { $in: ["INACTIVE", "LOCKED"] };
      else userFilter._id = { $in: [] };
    }
    if (q.search) {
      const escaped = q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchExpression = { $regex: escaped, $options: "i" };
      filter.$or = [
        { fullName: searchExpression },
        { membershipNumber: searchExpression },
        { phone: searchExpression },
        { email: searchExpression }
      ];
      userFilter.$or = [
        { fullName: searchExpression },
        { phone: searchExpression },
        { email: searchExpression }
      ];
    }
    const linkedMemberIds = await Member.distinct("linkedUserId", { linkedUserId: { $ne: null } });
    if (userFilter._id?.$eq) userFilter._id.$nin = linkedMemberIds;
    else if (!userFilter._id) userFilter._id = { $nin: linkedMemberIds };

    const [members, users] = await Promise.all([
      Member.find(filter).populate("linkedUserId", "role accountStatus").sort(q.sort),
      User.find(userFilter).select("fullName email phone role accountStatus createdAt").lean()
    ]);
    const combined = [...members, ...users.map(virtualMember)].sort((left, right) => compareMembers(left, right, q.sort));
    const total = combined.length;
    const paginated = combined.slice((q.page - 1) * q.limit, q.page * q.limit);
    res.json({
      success: true,
      data: {
        members: paginated.map((member) => serializeMember(member, req)),
        pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) }
      }
    });
  } catch (error) { next(error); }
}

export async function getMember(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Member not found" });
    let member = await Member.findById(req.params.id).populate("linkedUserId", "role accountStatus");
    if (!member) {
      const user = await User.findById(req.params.id).select("fullName email phone role accountStatus createdAt").lean();
      if (user?.role === "MEMBER") member = virtualMember(user);
    }
    if (!member) return res.status(404).json({ success: false, message: "Member not found" });
    const linkedUserId = member.linkedUserId?._id || member.linkedUserId;
    if (req.user.role === "MEMBER" && linkedUserId?.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "You can only view your own member profile" });
    }
    res.json({ success: true, data: { member: serializeMember(member, req) } });
  } catch (error) { next(error); }
}

export async function createMember(req, res, next) {
  try {
    const input = validate(createSchema, req.body);
    const existing = await Member.findOne({
      $or: [
        { phone: input.phone.replace(/\D/g, "").length === 10 ? `+91${input.phone.replace(/\D/g, "")}` : `+${input.phone.replace(/\D/g, "")}` },
        ...(input.email ? [{ email: input.email }] : [])
      ]
    });
    if (existing) {
      return res.status(409).json({ success: false, message: "A member with this phone or email already exists" });
    }

    let member;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        member = await Member.create({
          ...input,
          membershipNumber: await generateMembershipNumber(input.joiningDate),
          createdBy: req.user._id,
          updatedBy: req.user._id
        });
        break;
      } catch (error) {
        if (error.code !== 11000) throw duplicateError(error);
      }
    }
    if (!member) throw new Error("Unable to create member after repeated membership number conflicts");

    await auditMemberChange(req.user, "MEMBER_CREATED", member, { createdBy: req.user.fullName });
    res.status(201).json({ success: true, data: { member: serializeMember(member, req) } });
  } catch (error) { next(duplicateError(error)); }
}

export async function updateMember(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Member not found" });
    const input = validate(updateSchema, req.body);
    if (Object.keys(input).length === 0) return res.status(400).json({ success: false, message: "At least one field is required" });
    const member = await Member.findById(req.params.id).select("+notes");
    if (!member) {
      const linkedUser = await User.findById(req.params.id);
      if (linkedUser?.role === "MEMBER" && (req.user.role === "ADMIN" || req.user.role === "SECRETARY")) {
        if (input.fullName !== undefined) linkedUser.fullName = input.fullName;
        if (input.phone !== undefined) {
          linkedUser.phone = input.phone;
          linkedUser.phoneVerified = false;
        }
        if (input.profilePhotoUrl !== undefined) linkedUser.profilePhotoUrl = input.profilePhotoUrl;
        await linkedUser.save();
        await auditMemberChange(req.user, "MEMBER_CONTACT_UPDATED", { _id: linkedUser._id, toObject: () => ({}) }, { updatedFields: Object.keys(input) });
        return res.json({ success: true, data: { member: serializeMember(virtualMember(linkedUser), req) } });
      }
      return res.status(404).json({ success: false, message: "Member not found" });
    }

    if (req.user.role === "MEMBER") {
      if (!member.linkedUserId?.equals(req.user._id)) return res.status(403).json({ success: false, message: "You can only update your own member profile" });
      const allowed = ["phone", "email", "address", "profilePhotoUrl"];
      const keys = Object.keys(input);
      if (keys.some((key) => !allowed.includes(key))) return res.status(403).json({ success: false, message: "Only permitted personal contact information can be updated" });
    }
    if (req.user.role === "SECRETARY") {
      if ("linkedUserId" in input || "membershipNumber" in input || "notes" in input) {
        return res.status(403).json({ success: false, message: "This member field is restricted" });
      }
    }
    if (req.user.role === "TREASURER") return res.status(403).json({ success: false, message: "Treasurers cannot modify members" });

    const before = member.toObject();
    if (input.linkedUserId !== undefined) {
      if (req.user.role !== "ADMIN") return res.status(403).json({ success: false, message: "Only administrators can link member accounts" });
      if (input.linkedUserId) {
        const user = await User.findById(input.linkedUserId);
        if (!user) return res.status(404).json({ success: false, message: "User account not found" });
        member.linkedUserId = user._id;
      } else {
        member.linkedUserId = null;
      }
    }
    for (const [key, value] of Object.entries(input)) {
      if (key !== "linkedUserId") member[key] = value;
    }
    member.updatedBy = req.user._id;
    await member.save();

    if (before.status !== member.status) {
      await auditMemberChange(req.user, "MEMBER_STATUS_CHANGED", member, { from: before.status, to: member.status });
    } else if ("linkedUserId" in input) {
      await auditMemberChange(req.user, "MEMBER_USER_LINK_CHANGED", member, { linkedUserId: member.linkedUserId?.toString() || null });
    } else {
      const contactKeys = ["phone", "email", "address", "profilePhotoUrl"];
      if (Object.keys(input).some((key) => contactKeys.includes(key))) {
        await auditMemberChange(req.user, "MEMBER_CONTACT_UPDATED", member, { updatedFields: Object.keys(input) });
      } else {
        await auditMemberChange(req.user, "MEMBER_UPDATED", member, { updatedFields: Object.keys(input) });
      }
    }
    res.json({ success: true, data: { member: serializeMember(member, req) } });
  } catch (error) { next(duplicateError(error)); }
}

export async function changeMemberStatus(req, res, next) {
  try {
    if (req.user.role !== "ADMIN" && req.user.role !== "SECRETARY") return res.status(403).json({ success: false, message: "You do not have permission to change member status" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Member not found" });
    const input = validate(z.object({ status: z.enum(MEMBERSHIP_STATUSES) }).strict(), req.body);
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).json({ success: false, message: "Member not found" });
    const previousStatus = member.status;
    member.status = input.status;
    member.updatedBy = req.user._id;
    await member.save();
    await auditMemberChange(req.user, "MEMBER_STATUS_CHANGED", member, { from: previousStatus, to: input.status });
    res.json({ success: true, data: { member: serializeMember(member, req) } });
  } catch (error) { next(error); }
}

export async function deleteMember(req, res, next) {
  try {
    if (req.user.role !== "ADMIN") return res.status(403).json({ success: false, message: "Only administrators can delete members" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Member not found" });
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).json({ success: false, message: "Member not found" });
    if (member.status === "ARCHIVED") return res.status(409).json({ success: false, message: "Member is already archived" });
    const previousStatus = member.status;
    member.status = "ARCHIVED";
    member.updatedBy = req.user._id;
    await member.save();
    await auditMemberChange(req.user, "MEMBER_STATUS_CHANGED", member, { from: previousStatus, to: "ARCHIVED", deleted: true });
    res.json({ success: true, data: { member: serializeMember(member, req) } });
  } catch (error) { next(error); }
}

export async function getMemberHistory(req, res, next) {
  try {
    if (req.user.role !== "ADMIN" && req.user.role !== "SECRETARY") return res.status(403).json({ success: false, message: "Member history is restricted" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Member not found" });
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).json({ success: false, message: "Member not found" });
    const logs = await AuditLog.find({
      action: { $in: ["MEMBER_CREATED", "MEMBER_UPDATED", "MEMBER_CONTACT_UPDATED", "MEMBER_STATUS_CHANGED", "MEMBER_USER_LINK_CHANGED"] },
      "details.memberId": member._id.toString()
    }).sort({ createdAt: -1 }).limit(200).populate("actorId", "fullName role");
    res.json({ success: true, data: { history: logs } });
  } catch (error) { next(error); }
}
