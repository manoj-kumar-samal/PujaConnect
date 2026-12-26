import { Router } from "express";
import { authenticate, authorizePermissions } from "../middleware/auth.middleware.js";
import {
  listMembers,
  getMember,
  createMember,
  updateMember,
  changeMemberStatus,
  deleteMember,
  getMemberHistory,
  publicMembers
} from "../controllers/member.controller.js";

export const memberRouter = Router();

memberRouter.get("/public", publicMembers);
memberRouter.use(authenticate);

memberRouter.get("/", authorizePermissions("members.view"), listMembers);
memberRouter.get("/:id", authorizePermissions("members.view"), getMember);
memberRouter.post("/", authorizePermissions("members.manage"), createMember);
memberRouter.patch("/:id", updateMember);
memberRouter.patch("/:id/status", authorizePermissions("members.manage"), changeMemberStatus);
memberRouter.delete("/:id", authorizePermissions("members.manage"), deleteMember);
memberRouter.get("/:id/history", authorizePermissions("members.manage"), getMemberHistory);
