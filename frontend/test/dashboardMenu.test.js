import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("public header preserves public navigation without dashboard menu duplication", () => {
  const header = fs.readFileSync(new URL("../src/components/public/PublicHeader.jsx", import.meta.url), "utf8");
  assert.equal(header.includes("dashboardLinks"), false);
  assert.equal(header.includes('["home", "/"]'), true);
  assert.equal(header.includes("!isDashboard"), true);
  assert.equal(header.includes("dashboardPublicLinkKeys"), true);
});

test("member edit and role management keep membership category and User role separate", () => {
  const memberEdit = fs.readFileSync(new URL("../src/app/dashboard/members/[id]/edit/page.jsx", import.meta.url), "utf8");
  const users = fs.readFileSync(new URL("../src/app/dashboard/users/page.jsx", import.meta.url), "utf8");
  assert.equal(memberEdit.includes("membershipCategory"), false);
  assert.equal(users.includes("updateAccount(loginUserId, { role: selectedRole })"), true);
});

test("settings page provides profile photo and password controls", () => {
  const page = fs.readFileSync(new URL("../src/app/dashboard/settings/page.jsx", import.meta.url), "utf8");
  assert.equal(page.includes('accept="image/jpeg,image/png,image/webp"'), true);
  assert.equal(page.includes("Current password"), true);
  assert.equal(page.includes("Confirm new password"), true);
  assert.equal(page.includes("saveProfile"), true);
  assert.equal(page.includes("saveProfilePhoto"), true);
});

test("settings email form uses component-scoped verification handlers and existing APIs", () => {
  const page = fs.readFileSync(new URL("../src/app/dashboard/settings/page.jsx", import.meta.url), "utf8");
  const emailHandler = page.indexOf("async function saveEmail(event)");
  const passwordHandler = page.indexOf("async function savePassword(event)");
  assert.ok(emailHandler >= 0 && emailHandler < passwordHandler);
  assert.equal(page.includes("<form onSubmit={saveEmail}"), true);
  assert.equal(page.includes("await updateMyEmail(email)"), true);
  assert.equal(page.includes("await resendEmailVerification()"), true);
  assert.equal(page.includes("emailVerified = true"), false);
});

test("user role changes call the auth accounts endpoint with the User ID", () => {
  const page = fs.readFileSync(new URL("../src/app/dashboard/users/page.jsx", import.meta.url), "utf8");
  const service = fs.readFileSync(new URL("../src/services/authService.js", import.meta.url), "utf8");
  assert.equal(page.includes("const next = {};"), true);
  assert.equal(page.includes("selectedRole"), true);
  assert.equal(page.includes("updateAccount(loginUserId, { role: selectedRole })"), true);
  assert.equal(page.includes("memberService"), false);
  assert.equal(service.includes("/auth/accounts/${encodeURIComponent(userId)}"), true);
  assert.equal(service.includes("/members/"), false);
});

test("member profile save keeps category and system role updates separate", () => {
  const page = fs.readFileSync(new URL("../src/app/dashboard/members/[id]/edit/page.jsx", import.meta.url), "utf8");
  assert.equal(page.includes("updateAccount"), false);
  assert.equal(page.includes("memberService.update(params.id, body)"), true);
  assert.equal(page.includes("updateAccount"), false);
});
