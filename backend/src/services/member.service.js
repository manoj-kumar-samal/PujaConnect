import mongoose from "mongoose";
import { Member } from "../models/Member.js";
import { User } from "../models/User.js";
import { Counter } from "../models/Counter.js";
import { AuditLog } from "../models/AuditLog.js";

export async function generateMembershipNumber(joiningDate = new Date(), { session } = {}) {
  const year = new Date(joiningDate).getUTCFullYear();
  const key = `memberNumber:${year}`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const counter = await Counter.findOneAndUpdate(
      { _id: key },
      { $inc: { sequence: 1 } },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true, ...(session ? { session } : {}) }
    );
    const number = `BC-${year}-${String(counter.sequence).padStart(4, "0")}`;
    const existsQuery = Member.exists({ membershipNumber: number });
    if (session) existsQuery.session(session);
    const exists = await existsQuery;
    if (!exists) return number;
  }
  throw new Error("Unable to allocate a unique membership number");
}

export async function auditMemberChange(actor, action, member, details = {}) {
  await AuditLog.create({
    action,
    actorId: actor._id,
    targetId: member.linkedUserId || null,
    details: { memberId: member._id.toString(), membershipNumber: member.membershipNumber, ...details },
    ipAddress: null
  });
}

export async function countRegisteredCommitteeMembers() {
  const linkedMemberIds = await Member.distinct("linkedUserId", { linkedUserId: { $ne: null } });
  const [memberCount, unlinkedMemberUserCount] = await Promise.all([
    Member.countDocuments({}),
    User.countDocuments({ role: "MEMBER", _id: { $nin: linkedMemberIds } })
  ]);
  return memberCount + unlinkedMemberUserCount;
}

export async function countActiveCommitteeMembers() {
  const linkedMemberIds = await Member.distinct("linkedUserId", { linkedUserId: { $ne: null } });
  const [activeMemberCount, activeUnlinkedUserCount] = await Promise.all([
    Member.countDocuments({ status: "ACTIVE" }),
    User.countDocuments({ role: "MEMBER", accountStatus: "ACTIVE", _id: { $nin: linkedMemberIds } })
  ]);
  return activeMemberCount + activeUnlinkedUserCount;
}

export async function countNewlyJoinedCommitteeMembers(startDate) {
  const linkedMemberIds = await Member.distinct("linkedUserId", { linkedUserId: { $ne: null } });
  const [newMemberCount, newUnlinkedUserCount] = await Promise.all([
    Member.countDocuments({ joiningDate: { $gte: startDate } }),
    User.countDocuments({ role: "MEMBER", createdAt: { $gte: startDate }, _id: { $nin: linkedMemberIds } })
  ]);
  return newMemberCount + newUnlinkedUserCount;
}
