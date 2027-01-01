import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import supertest from "supertest";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";

let mongod, request, adminToken, secretaryToken, memberToken, secondMemberToken, treasurerToken, member, secondMember;
const { User } = await import("../src/models/User.js");
const { Member } = await import("../src/models/Member.js");
const { Event } = await import("../src/models/Event.js");
const { Task } = await import("../src/models/Task.js");
const { AuditLog } = await import("../src/models/AuditLog.js");
const { Notification } = await import("../src/models/Notification.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");
const { getUpcomingEvents } = await import("../src/services/dashboard.service.js");

async function createUser(role, suffix) {
  const user = await User.create({ fullName: `${role} Task User ${suffix}`, email: `phase10-${role}-${suffix}@test.local`, phone: `+9197${String(suffix).padStart(8, "0")}`, passwordHash: "unused", role, accountStatus: "ACTIVE", emailVerified: true });
  return { user, token: createToken(user) };
}
function auth(token) { return { Authorization: `Bearer ${token}`, Cookie: "pujaconnect_csrf=test-token", "X-CSRF-Token": "test-token" }; }

before(async () => {
  mongod = await MongoMemoryServer.create({
    binary: { version: "7.0.24" },
    instance: { launchTimeout: 60_000 }
  });
  await mongoose.connect(mongod.getUri());
  const app = (await import("../src/server.js")).app;
  request = supertest(app);
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  const admin = await createUser("ADMIN", 31);
  const secretary = await createUser("SECRETARY", 32);
  const memberData = await createUser("MEMBER", 33);
  const secondMemberData = await createUser("MEMBER", 34);
  const treasurer = await createUser("TREASURER", 35);
  adminToken = admin.token; secretaryToken = secretary.token; memberToken = memberData.token; secondMemberToken = secondMemberData.token; treasurerToken = treasurer.token;
  member = await Member.create({ fullName: "Linked Member", membershipNumber: "BC-2027-9001", phone: "+919700000001", address: "Palapatana Test", status: "ACTIVE", linkedUserId: memberData.user._id, joiningDate: new Date(), createdBy: admin.user._id, updatedBy: admin.user._id });
  secondMember = await Member.create({ fullName: "Linked Second Member", membershipNumber: "BC-2027-9002", phone: "+919700000002", address: "Palapatana Test", status: "ACTIVE", linkedUserId: secondMemberData.user._id, joiningDate: new Date(), createdBy: admin.user._id, updatedBy: admin.user._id });
});

after(async () => { await mongoose.disconnect(); if (mongod) await mongod.stop(); });

test("events validate dates, create unique numbers and publish/cancel", async () => {
  const invalid = await request.post("/api/v1/events").set(auth(adminToken)).send({ title: "Invalid Date Event", eventType: "MEETING", startDateTime: "2027-02-10T10:00:00", endDateTime: "2027-02-10T09:00:00" });
  assert.equal(invalid.status, 400);
  const created = await request.post("/api/v1/events").set(auth(secretaryToken)).send({ title: "Pandal Preparation", eventType: "PREPARATION", startDateTime: "2027-02-09T08:00:00", endDateTime: "2027-02-09T18:00:00", venue: "Palapatana", isPublic: true, status: "DRAFT" });
  assert.equal(created.status, 201);
  assert.match(created.body.data.event.eventNumber, /^EVT-2027-\d{4}$/);
  assert.equal(await Notification.countDocuments({ relatedEntityId: created.body.data.event.id }), 0);
  const published = await request.patch(`/api/v1/events/${created.body.data.event.id}/status`).set(auth(secretaryToken)).send({ status: "PUBLISHED" });
  assert.equal(published.status, 200);
  const secretary = await User.findOne({ role: "SECRETARY" });
  const eventNotifications = await Notification.find({ relatedEntityId: created.body.data.event.id, type: "EVENT_PUBLISHED" });
  assert.equal(eventNotifications.length, 5);
  assert.equal(eventNotifications.every((item) => item.sender.toString() === secretary._id.toString()), true);
  const cancelled = await request.patch(`/api/v1/events/${created.body.data.event.id}/status`).set(auth(adminToken)).send({ status: "CANCELLED" });
  assert.equal(cancelled.status, 200);
  assert.equal(await Notification.countDocuments({ relatedEntityId: created.body.data.event.id, type: "EVENT_CANCELLED" }), 5);
  assert.equal((await Notification.findOne({ relatedEntityId: created.body.data.event.id, type: "EVENT_CANCELLED" })).actionUrl, "/dashboard/notifications");
});

test("public event API exposes only published public events", async () => {
  const privateEvent = await request.post("/api/v1/events").set(auth(adminToken)).send({ title: "Private Meeting", eventType: "MEETING", startDateTime: "2027-02-09T10:00:00", endDateTime: "2027-02-09T11:00:00", isPublic: false, status: "PUBLISHED" });
  assert.equal(privateEvent.status, 201);
  const publicEvent = await request.post("/api/v1/events").set(auth(adminToken)).send({ title: "Saraswati Puja", eventType: "PUJA", startDateTime: "2027-02-11T07:00:00", endDateTime: "2027-02-11T20:00:00", isPublic: true, status: "PUBLISHED" });
  assert.equal(publicEvent.status, 201);
  const list = await request.get("/api/v1/events/public");
  assert.equal(list.status, 200);
  assert.equal(list.body.data.events.length, 1);
  assert.equal(list.body.data.events[0].title, "Saraswati Puja");
  assert.equal("createdBy" in list.body.data.events[0], false);
  const privateDetail = await request.get(`/api/v1/events/public/${privateEvent.body.data.event.id}`);
  assert.equal(privateDetail.status, 404);
});

test("task notifications use actual sender and only assigned/creator recipients", async () => {
  const secretary = await User.findOne({ role: "SECRETARY" });
  const created = await request.post("/api/v1/tasks").set(auth(secretaryToken)).send({
    title: "Notification Recipient Task",
    assignedTo: [member.linkedUserId.toString()],
    priority: "HIGH"
  });
  assert.equal(created.status, 201);
  const taskId = created.body.data.task.id;

  const assignment = await Notification.findOne({ relatedEntityId: taskId, recipient: member.linkedUserId });
  assert.ok(assignment);
  assert.equal(assignment.sender.toString(), secretary._id.toString());
  assert.equal(assignment.type, "TASK_ASSIGNED");

  const creatorAssignmentCopy = await Notification.findOne({ relatedEntityId: taskId, recipient: secretary._id });
  assert.equal(creatorAssignmentCopy, null);

  const unrelated = await Notification.findOne({ relatedEntityId: taskId, recipient: secondMember.linkedUserId });
  assert.equal(unrelated, null);

  const memberUnread = await request.get("/api/v1/notifications/unread-count").set(auth(memberToken));
  assert.equal(memberUnread.body.data.unreadCount, 1);

  await request.patch(`/api/v1/tasks/${taskId}`).set(auth(secretaryToken)).send({ title: "Updated Notification Task" });
  const updateNotification = await Notification.findOne({ relatedEntityId: taskId, type: "TASK_UPDATED", recipient: member.linkedUserId });
  assert.ok(updateNotification);
  assert.equal(updateNotification.sender.toString(), secretary._id.toString());

  await request.patch(`/api/v1/tasks/${taskId}/status`).set(auth(memberToken)).send({ status: "IN_PROGRESS" });
  const creatorStatusNotification = await Notification.findOne({ relatedEntityId: taskId, type: "TASK_STATUS_CHANGED", recipient: secretary._id });
  assert.ok(creatorStatusNotification);
  assert.equal(creatorStatusNotification.sender.toString(), member.linkedUserId.toString());
});

test("tasks reject unlinked and inactive assignments and allocate unique numbers concurrently", async () => {
  const unlinked = await request.post("/api/v1/tasks").set(auth(secretaryToken)).send({ title: "Unlinked Task", assignedTo: ["000000000000000000000001"] });
  assert.equal(unlinked.status, 400);
  const responses = await Promise.all(Array.from({ length: 4 }, (_, index) =>
    request.post("/api/v1/tasks").set(auth(adminToken)).send({ title: `Concurrent Task ${index}`, priority: "MEDIUM", assignedTo: [member.linkedUserId.toString()] })
  ));
  assert.equal(responses.filter((response) => response.status === 201).length, 4);
  assert.equal(new Set(responses.map((response) => response.body.data.task.taskNumber)).size, 4);
});

test("member ownership is enforced for status updates", async () => {
  const created = await request.post("/api/v1/tasks").set(auth(secretaryToken)).send({ title: "Owned Task", assignedTo: [member.linkedUserId.toString()], priority: "HIGH" });
  assert.equal(created.status, 201);
  const id = created.body.data.task.id;
  const ownUpdate = await request.patch(`/api/v1/tasks/${id}/status`).set(auth(memberToken)).send({ status: "IN_PROGRESS" });
  assert.equal(ownUpdate.status, 200);
  const completed = await request.patch(`/api/v1/tasks/${id}/status`).set(auth(memberToken)).send({ status: "COMPLETED", completionNotes: "Setup completed" });
  assert.equal(completed.status, 200);
  const reopened = await request.patch(`/api/v1/tasks/${id}/status`).set(auth(memberToken)).send({ status: "IN_PROGRESS" });
  assert.equal(reopened.status, 200);
  const foreign = await request.post("/api/v1/tasks").set(auth(adminToken)).send({ title: "Foreign Task", assignedTo: [secondMember.linkedUserId.toString()] });
  assert.equal(foreign.status, 201);
  const unauthorized = await request.patch(`/api/v1/tasks/${foreign.body.data.task.id}/status`).set(auth(memberToken)).send({ status: "COMPLETED" });
  assert.equal(unauthorized.status, 403);
});

test("invalid task transitions and unauthorized reassignment are rejected", async () => {
  const created = await request.post("/api/v1/tasks").set(auth(adminToken)).send({ title: "Transition Task", assignedTo: [member.linkedUserId.toString()] });
  const id = created.body.data.task.id;
  const invalid = await request.patch(`/api/v1/tasks/${id}/status`).set(auth(adminToken)).send({ status: "COMPLETED" });
  assert.equal(invalid.status, 409);
  const reassignedByMember = await request.patch(`/api/v1/tasks/${id}/assign`).set(auth(memberToken)).send({ assignedTo: [secondMember.linkedUserId.toString()] });
  assert.equal(reassignedByMember.status, 403);
  const reassigned = await request.patch(`/api/v1/tasks/${id}/assign`).set(auth(secretaryToken)).send({ assignedTo: [secondMember.linkedUserId.toString()] });
  assert.equal(reassigned.status, 200);
});

test("overdue calculation and role-specific task stats", async () => {
  const overdue = await request.post("/api/v1/tasks").set(auth(adminToken)).send({ title: "Overdue Task", assignedTo: [member.linkedUserId.toString()], dueDate: "2026-01-01" });
  assert.equal(overdue.status, 201);
  const stats = await request.get("/api/v1/tasks/stats").set(auth(adminToken));
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.overdueTasks, 1);
  const memberStats = await request.get("/api/v1/tasks/stats").set(auth(memberToken));
  assert.equal(memberStats.status, 200);
  assert.equal(memberStats.body.data.overdueTasks, 1);
  const treasurerStats = await request.get("/api/v1/tasks/stats").set(auth(treasurerToken));
  assert.equal(treasurerStats.status, 403);
});

test("treasurer cannot manage events or tasks, and member cannot access others tasks", async () => {
  const eventCreate = await request.post("/api/v1/events").set(auth(treasurerToken)).send({ title: "Unauthorized Event", eventType: "MEETING", startDateTime: "2027-02-10T10:00:00", endDateTime: "2027-02-10T11:00:00" });
  assert.equal(eventCreate.status, 403);
  const taskCreate = await request.post("/api/v1/tasks").set(auth(treasurerToken)).send({ title: "Unauthorized Task" });
  assert.equal(taskCreate.status, 403);
  const foreign = await request.post("/api/v1/tasks").set(auth(adminToken)).send({ title: "Foreign Member Task", assignedTo: [secondMember.linkedUserId.toString()] });
  const getForeign = await request.get(`/api/v1/tasks/${foreign.body.data.task.id}`).set(auth(memberToken));
  assert.equal(getForeign.status, 403);
});

test("search and pagination work for tasks", async () => {
  for (let index = 0; index < 3; index += 1) await request.post("/api/v1/tasks").set(auth(secretaryToken)).send({ title: `Search Task ${index}`, assignedTo: [member.linkedUserId.toString()] });
  const list = await request.get("/api/v1/tasks?search=Search&page=1&limit=2").set(auth(adminToken));
  assert.equal(list.status, 200);
  assert.equal(list.body.data.tasks.length, 2);
  assert.equal(list.body.data.pagination.total, 3);
});

test("MEMBER cannot access another user's task and audit history is preserved", async () => {
  const foreign = await request.post("/api/v1/tasks").set(auth(adminToken)).send({
    title: "Second member-owned Task",
    assignedTo: [secondMember.linkedUserId.toString()]
  });
  assert.equal(foreign.status, 201);
  const id = foreign.body.data.task.id;
  const directGet = await request.get(`/api/v1/tasks/${id}`).set(auth(memberToken));
  assert.equal(directGet.status, 403);
  const secondMemberGet = await request.get(`/api/v1/tasks/${id}`).set(auth(secondMemberToken));
  assert.equal(secondMemberGet.status, 200);
  const secondMemberUpdate = await request.patch(`/api/v1/tasks/${id}/status`).set(auth(secondMemberToken)).send({
    status: "IN_PROGRESS",
    completionNotes: "Member work started"
  });
  assert.equal(secondMemberUpdate.status, 200);
  const history = await request.get(`/api/v1/tasks/${id}/history`).set(auth(adminToken));
  assert.equal(history.status, 200);
  assert.ok(history.body.data.history.some((item) => item.action === "TASK_ASSIGNED"));
  assert.ok(history.body.data.history.some((item) => item.action === "TASK_STATUS_CHANGED"));
});

test("timestamps store UTC and 11 February 2027 midnight boundary is preserved", async () => {
  const inputStart = "2027-02-11T00:00:00+05:30";
  const inputEnd = "2027-02-11T06:30:00+05:30";
  const created = await request.post("/api/v1/events").set(auth(adminToken)).send({
    title: "Saraswati Puja 2027",
    eventType: "PUJA",
    startDateTime: inputStart,
    endDateTime: inputEnd,
    isPublic: true,
    status: "PUBLISHED"
  });
  assert.equal(created.status, 201);
  const stored = await Event.findById(created.body.data.event.id);
  assert.equal(stored.startDateTime.toISOString(), "2027-02-10T18:30:00.000Z");
  assert.equal(stored.endDateTime.toISOString(), "2027-02-11T01:00:00.000Z");
  const kolkataStart = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(stored.startDateTime);
  assert.match(kolkataStart, /11/);
  assert.match(kolkataStart, /02/);
});

test("dashboard upcoming events filter, sort and limit by startDateTime", async () => {
  const now = Date.now();
  const adminId = (await User.findOne({ role: "ADMIN" }))._id;
  const startsAt = (offset) => new Date(now + offset);
  const endsAt = (offset) => new Date(now + offset + 60_000);

  await Event.create([
    {
      eventNumber: "EVT-2027-9901",
      title: "Later Published Event",
      eventType: "MEETING",
      startDateTime: startsAt(120_000),
      endDateTime: endsAt(120_000),
      status: "PUBLISHED",
      createdBy: adminId,
      updatedBy: adminId
    },
    {
      eventNumber: "EVT-2027-9902",
      title: "Soonest Published Event",
      eventType: "MEETING",
      startDateTime: startsAt(60_000),
      endDateTime: endsAt(60_000),
      status: "PUBLISHED",
      createdBy: adminId,
      updatedBy: adminId
    }
  ]);
  await Event.collection.insertOne({
    title: "Unpublished Event",
    startDateTime: startsAt(30_000),
    status: "UNPUBLISHED"
  });

  const events = await getUpcomingEvents(1);

  assert.equal(events.length, 1);
  assert.equal(events[0].title, "Soonest Published Event");
});

test("dashboard task statistics come from actual database records", async () => {
  await Task.create({
    taskNumber: "TASK-2027-9901",
    title: "Dashboard Todo",
    assignedTo: [member.linkedUserId],
    priority: "MEDIUM",
    status: "TODO",
    dueDate: new Date("2026-01-01T00:00:00Z"),
    createdBy: (await User.findOne({ role: "ADMIN" }))._id,
    updatedBy: (await User.findOne({ role: "ADMIN" }))._id
  });
  await Task.create({
    taskNumber: "TASK-2027-9902",
    title: "Dashboard Completed",
    assignedTo: [member.linkedUserId],
    priority: "LOW",
    status: "COMPLETED",
    completedAt: new Date(),
    createdBy: (await User.findOne({ role: "ADMIN" }))._id,
    updatedBy: (await User.findOne({ role: "ADMIN" }))._id
  });
  const dashboard = await request.get("/api/v1/dashboard/summary").set(auth(adminToken));
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.data.pendingTasks, 1);
  assert.equal(dashboard.body.data.completedTasks, 1);
  assert.equal(dashboard.body.data.overdueTasks, 1);
  const secretaryDashboard = await request.get("/api/v1/dashboard/summary").set(auth(secretaryToken));
  assert.equal(secretaryDashboard.status, 200);
  assert.equal(secretaryDashboard.body.data.pendingTasks, 1);
  assert.equal(secretaryDashboard.body.data.completedTasks, 1);
});
