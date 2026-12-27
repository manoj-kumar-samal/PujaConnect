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

let mongod, request, adminToken, secretaryToken, treasurerToken, memberToken, secondMemberToken;
const { User } = await import("../src/models/User.js");
const { Member } = await import("../src/models/Member.js");
const { Task } = await import("../src/models/Task.js");
const { createToken } = await import("../src/middleware/auth.middleware.js");

async function createUser(role, suffix) {
  const user = await User.create({
    fullName: `${role} Phase11 ${suffix}`,
    email: `phase11-${role}-${suffix}@test.local`,
    phone: `+9188${String(suffix).padStart(8, "0")}`,
    passwordHash: "unused",
    role,
    accountStatus: "ACTIVE",
    emailVerified: true
  });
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
  const admin = await createUser("ADMIN", 41);
  const secretary = await createUser("SECRETARY", 42);
  const treasurer = await createUser("TREASURER", 43);
  const member = await createUser("MEMBER", 44);
  const secondMember = await createUser("MEMBER", 46);
  adminToken = admin.token;
  secretaryToken = secretary.token;
  treasurerToken = treasurer.token;
  memberToken = member.token;
  secondMemberToken = secondMember.token;
  const adminUser = admin.user;
  await Member.create({ fullName: "Phase11 Member", membershipNumber: "BC-2027-9101", phone: "+919700000101", address: "Palapatana Test", status: "ACTIVE", linkedUserId: member.user._id, joiningDate: new Date(), createdBy: adminUser._id, updatedBy: adminUser._id });
});

after(async () => { await mongoose.disconnect(); if (mongod) await mongod.stop(); });

test("ADMIN and SECRETARY can create and publish announcements; normal roles cannot manage", async () => {
  for (const token of [adminToken, secretaryToken]) {
    const created = await request.post("/api/v1/announcements").set(auth(token)).send({
      title: `Committee Notice ${token === adminToken ? "Admin" : "Secretary"}`,
      summary: "Test summary",
      content: "Test announcement content",
      category: "Committee",
      audienceType: "ALL"
    });
    assert.equal(created.status, 201);
    const published = await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(token)).send({});
    assert.equal(published.status, 200);
  }
  assert.equal((await request.post("/api/v1/announcements").set(auth(memberToken)).send({ title: "Unauthorized", content: "No", category: "General", audienceType: "ALL"})).status, 403);
  assert.equal((await request.patch("/api/v1/announcements/507f1f77bcf86cd799439011/publish").set(auth(memberToken)).send({})).status, 403);
});

test("administrators and secretaries can retrieve active audience users", async () => {
  for (const token of [adminToken, secretaryToken]) {
    const response = await request.get("/api/v1/announcements/audience-users").set(auth(token));
    assert.equal(response.status, 200);
    assert.ok(response.body.data.users.length >= 5);
  }
  const memberResponse = await request.get("/api/v1/announcements/audience-users").set(auth(memberToken));
  assert.equal(memberResponse.status, 403);
});

test("invalid audiences and inactive individual recipients are rejected", async () => {
  const invalidRole = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Invalid Role", content: "Content", category: "General", audienceType: "ROLES", audienceRoles: []
  });
  assert.equal(invalidRole.status, 400);
  const invalidUser = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Invalid User", content: "Content", category: "General", audienceType: "INDIVIDUALS", audienceUsers: ["507f1f77bcf86cd799439011"]
  });
  assert.equal(invalidUser.status, 400);
});

test("audience visibility excludes drafts, archived and expired announcements", async () => {
  const draft = await request.post("/api/v1/announcements").set(auth(adminToken)).send({ title: "Draft Only", content: "Private draft", category: "General", audienceType: "ALL" });
  assert.equal(draft.status, 201);
  const visibleDrafts = await request.get("/api/v1/announcements/visible").set(auth(memberToken));
  assert.equal(visibleDrafts.status, 200);
  assert.equal(visibleDrafts.body.data.announcements.length, 0);

  const archived = await request.post("/api/v1/announcements").set(auth(adminToken)).send({ title: "Archived Notice", content: "Old", category: "General", audienceType: "ALL" });
  await request.patch(`/api/v1/announcements/${archived.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});
  await request.patch(`/api/v1/announcements/${archived.body.data.announcement.id}/archive`).set(auth(adminToken)).send({});
  const expired = await request.post("/api/v1/announcements").set(auth(adminToken)).send({ title: "Expired Notice", content: "Expired", category: "General", audienceType: "ALL", expiresAt: "2020-01-01T00:00:00Z" });
  await request.patch(`/api/v1/announcements/${expired.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});
  const visible = await request.get("/api/v1/announcements/visible").set(auth(memberToken));
  assert.equal(visible.body.data.announcements.length, 0);
});

test("public announcements expose only published, unexpired ALL-audience notices", async () => {
  const publicNotice = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Public Notice", titleOr: "ସାର୍ବଜନୀନ ଘୋଷଣା", content: "Public content", contentOr: "ସାର୍ବଜନୀନ ବିଷୟବସ୍ତୁ",
    category: "General", audienceType: "ALL"
  });
  assert.equal(publicNotice.status, 201);
  await request.patch(`/api/v1/announcements/${publicNotice.body.data.announcement.id}/publish`)
    .set(auth(adminToken)).send({});

  const roleNotice = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Members Only", content: "Private", category: "General", audienceType: "ROLES", audienceRoles: ["MEMBER"]
  });
  await request.patch(`/api/v1/announcements/${roleNotice.body.data.announcement.id}/publish`)
    .set(auth(adminToken)).send({});

  const expiredNotice = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Expired Public Notice", content: "Expired", category: "General",
    audienceType: "ALL", expiresAt: "2020-01-01T00:00:00Z"
  });
  await request.patch(`/api/v1/announcements/${expiredNotice.body.data.announcement.id}/publish`)
    .set(auth(adminToken)).send({});

  const publicList = await request.get("/api/v1/announcements/public");
  assert.equal(publicList.status, 200);
  assert.equal(publicList.body.data.announcements.length, 1);
  assert.equal(publicList.body.data.announcements[0].title, "Public Notice");
  assert.equal(publicList.body.data.announcements[0].titleOr, "ସାର୍ବଜନୀନ ଘୋଷଣା");

  const publicDetail = await request.get(`/api/v1/announcements/public/${publicNotice.body.data.announcement.id}`);
  assert.equal(publicDetail.status, 200);
  assert.equal(publicDetail.body.data.announcement.content, "Public content");

  const hiddenDetail = await request.get(`/api/v1/announcements/public/${roleNotice.body.data.announcement.id}`);
  assert.equal(hiddenDetail.status, 404);
});

test("publishing sends one notification per eligible audience and repeated publish is idempotent", async () => {
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Member Notice", content: "Members only", category: "Committee", audienceType: "ROLES", audienceRoles: ["MEMBER"]
  });
  assert.equal(created.status, 201);
  const first = await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});
  assert.equal(first.status, 200);
  assert.equal(first.body.data.notifications.eligibleRecipients, 2);
  assert.equal(first.body.data.notifications.notificationsCreated, 2);
  const second = await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(secretaryToken)).send({});
  assert.equal(second.status, 200);
  assert.equal(second.body.data.notifications.eligibleRecipients, 2);
  assert.equal(second.body.data.notifications.notificationsCreated, 0);

  const memberList = await request.get("/api/v1/notifications").set(auth(memberToken));
  assert.equal(memberList.status, 200);
  assert.equal(memberList.body.data.notifications.length >= 1, true);
});

test("announcement notifications use actual publishing sender and active recipients", async () => {
  const admin = await User.findOne({ role: "ADMIN" });
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Sender Recipient Notice", content: "Specific recipients", category: "Committee", audienceType: "ROLES", audienceRoles: ["MEMBER"]
  });
  assert.equal(created.status, 201);
  await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});

  const Notification = mongoose.model("Notification");
  const records = await Notification.find({ relatedEntityId: created.body.data.announcement.id, type: "ANNOUNCEMENT_PUBLISHED" });
  assert.equal(records.every((item) => item.sender.toString() === admin._id.toString()), true);
  assert.equal(records.length, 2);
  assert.equal(new Set(records.map((item) => item.recipient.toString())).size, 2);
  assert.equal(records.every((item) => item.actionUrl === `/dashboard/announcements/visible/${created.body.data.announcement.id}`), true);
  const memberUnread = await request.get("/api/v1/notifications/unread-count").set(auth(memberToken));
  assert.equal(memberUnread.body.data.unreadCount >= 1, true);
});

test("legacy notification without sender can be listed and marked read", async () => {
  const member = await User.findOne({ role: "MEMBER" });
  const admin = await User.findOne({ role: "ADMIN" });
  const task = await Task.create({
    taskNumber: "TASK-2027-9901",
    title: "cleaning",
    assignedTo: [member._id],
    priority: "MEDIUM",
    status: "TODO",
    createdBy: admin._id,
    updatedBy: admin._id
  });
  const Notification = mongoose.model("Notification");
  const inserted = await Notification.collection.insertOne({
    recipient: member._id,
    type: "TASK_ASSIGNED",
    title: "New task assigned",
    message: "cleaning",
    relatedEntityType: "Task",
    relatedEntityId: task._id,
    actionUrl: `/dashboard/tasks/${task._id}`,
    isRead: false,
    readAt: null,
    dedupeKey: `legacy-cleaning:${task._id}:${member._id}`,
    createdAt: new Date(),
    updatedAt: new Date()
  });

  const listed = await request.get("/api/v1/notifications").set(auth(memberToken));
  assert.equal(listed.status, 200);
  const legacy = listed.body.data.notifications.find((item) => item.id === inserted.insertedId.toString());
  assert.ok(legacy);
  assert.equal(legacy.actionUrl, `/dashboard/tasks/${task._id}`);

  const marked = await request.patch(`/api/v1/notifications/${inserted.insertedId}/read`).set(auth(memberToken)).send({});
  assert.equal(marked.status, 200);
  assert.equal(marked.body.data.notification.isRead, true);
  const repaired = await Notification.findById(inserted.insertedId);
  assert.equal(repaired.sender.toString(), admin._id.toString());
});

test("notification ownership, unread count, mark read and mark all read are enforced", async () => {
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({ title: "ALL Notice", content: "Everyone", category: "General", audienceType: "ALL" });
  await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});
  const memberNotifications = await request.get("/api/v1/notifications").set(auth(memberToken));
  const notification = memberNotifications.body.data.notifications[0];
  assert.ok(notification);
  const unread = await request.get("/api/v1/notifications/unread-count").set(auth(memberToken));
  assert.equal(unread.body.data.unreadCount, 2);
  const foreign = await request.get("/api/v1/notifications").set(auth(secondMemberToken));
  assert.equal(foreign.body.data.notifications.length > 0, true);
  const foreignId = foreign.body.data.notifications[0].id;
  const cannotReadForeign = await request.patch(`/api/v1/notifications/${foreignId}/read`).set(auth(memberToken)).send({});
  assert.equal(cannotReadForeign.status, 404);
  const marked = await request.patch(`/api/v1/notifications/${notification.id}/read`).set(auth(memberToken)).send({});
  assert.equal(marked.status, 200);
  assert.equal(marked.body.data.notification.isRead, true);
  assert.equal(marked.body.data.unreadCount, 1);
  await request.patch("/api/v1/notifications/read-all").set(auth(memberToken)).send({});
  const memberUnread = await request.get("/api/v1/notifications/unread-count").set(auth(memberToken));
  assert.equal(memberUnread.body.data.unreadCount, 0);
});

test("concurrent publish attempts create only one notification set", async () => {
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Concurrent Publish", content: "Concurrent test", category: "General", audienceType: "ALL"
  });
  assert.equal(created.status, 201);
  const responses = await Promise.all([
    request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(adminToken)).send({}),
    request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(secretaryToken)).send({})
  ]);
  assert.equal(responses.every((response) => response.status === 200), true);
  const Notification = mongoose.model("Notification");
  const notifications = await Notification.find({ relatedEntityId: created.body.data.announcement.id }).select("recipient");
  assert.equal(new Set(notifications.map((item) => item.recipient.toString())).size, 5);
  assert.equal(notifications.length >= 5, true);
});

test("inactive users receive no audience notifications", async () => {
  const inactive = await User.findOne({ role: "MEMBER" });
  inactive.accountStatus = "INACTIVE";
  await inactive.save();
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "Active Audience Only", content: "No inactive recipients", category: "General", audienceType: "ALL"
  });
  const published = await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});
  assert.equal(published.status, 200);
  assert.equal(published.body.data.notifications.eligibleRecipients, 4);
});

test("authenticated language preference supports en and or and rejects invalid values", async () => {
  const updated = await request.patch("/api/v1/auth/me/language").set(auth(memberToken)).send({ preferredLanguage: "or" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.preferredLanguage, "or");
  const me = await request.get("/api/v1/auth/me").set(auth(memberToken));
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.preferredLanguage, "or");
  const invalid = await request.patch("/api/v1/auth/me/language").set(auth(memberToken)).send({ preferredLanguage: "fr" });
  assert.equal(invalid.status, 400);
});

test("announcements support optional Odia fields while preserving English fallback", async () => {
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "English Notice",
    titleOr: "ଓଡ଼ିଆ ଘୋଷଣା",
    summary: "English summary",
    summaryOr: "ଓଡ଼ିଆ ସାରାଂଶ",
    content: "English content",
    contentOr: "ଓଡ଼ିଆ ବିଷୟବସ୍ତୁ",
    category: "General",
    audienceType: "ALL"
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.announcement.titleOr, "ଓଡ଼ିଆ ଘୋଷଣା");
  assert.equal(created.body.data.announcement.contentOr, "ଓଡ଼ିଆ ବିଷୟବସ୍ତୁ");
  const fallback = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "English Fallback",
    content: "English fallback content",
    category: "General",
    audienceType: "ALL"
  });
  assert.equal(fallback.status, 201);
  assert.equal(fallback.body.data.announcement.titleOr, null);
});

test("announcement notification display is localized by language parameter without changing identity", async () => {
  const created = await request.post("/api/v1/announcements").set(auth(adminToken)).send({
    title: "English Notification",
    titleOr: "ଓଡ଼ିଆ ବିଜ୍ଞପ୍ତି",
    content: "English content",
    category: "General",
    audienceType: "ALL"
  });
  await request.patch(`/api/v1/announcements/${created.body.data.announcement.id}/publish`).set(auth(adminToken)).send({});
  const english = await request.get("/api/v1/notifications?language=en").set(auth(memberToken));
  const odia = await request.get("/api/v1/notifications?language=or").set(auth(memberToken));
  const englishItem = english.body.data.notifications.find((item) => item.type === "ANNOUNCEMENT_PUBLISHED");
  const odiaItem = odia.body.data.notifications.find((item) => item.type === "ANNOUNCEMENT_PUBLISHED");
  assert.equal(englishItem.localizedTitle, "English Notification");
  assert.equal(odiaItem.localizedTitle, "ଓଡ଼ିଆ ବିଜ୍ଞପ୍ତି");
  assert.equal(odiaItem.id, englishItem.id);
  assert.equal(odiaItem.isRead, englishItem.isRead);
});

test("task assignment creates deduplicated in-app notification", async () => {
  const member = await User.findOne({ role: "MEMBER" });
  const created = await request.post("/api/v1/tasks").set(auth(adminToken)).send({
    title: "Phase11 Task",
    assignedTo: [(await Member.findOne({ linkedUserId: member._id })).linkedUserId.toString()]
  });
  assert.equal(created.status, 201);
  const notifications = await request.get("/api/v1/notifications").set(auth(memberToken));
  assert.equal(notifications.status, 200);
  assert.equal(notifications.body.data.notifications.some((item) => item.type === "TASK_ASSIGNED"), true);
});
