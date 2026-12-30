import test from "node:test";
import assert from "node:assert/strict";
import { getDashboardNavigation } from "../src/utils/dashboardNavigation.js";

function labels(user) {
  return getDashboardNavigation(user).map((item) => item.label);
}

test("each role has exactly one entry per menu label and href", () => {
  for (const role of ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"]) {
    const items = getDashboardNavigation({ role, permissions: ["*"] });
    assert.equal(new Set(items.map((item) => item.label)).size, items.length);
    assert.equal(new Set(items.map((item) => item.href)).size, items.length);
  }
});

test("dashboard navigation derives menu items from backend permissions", () => {
  assert.deepEqual(labels({ role: "ADMIN", permissions: ["*"] }), [
    "Dashboard", "My Donations", "Members", "User Management", "Donations", "Bank Accounts", "UPI Settings", "Expenses",
    "Financial Reports", "Events", "Announcements", "Tasks", "Gallery", "Settings"
  ]);

  assert.deepEqual(labels({
    role: "SECRETARY",
    permissions: ["members.view", "events.view", "donations.view", "expenses.view", "announcements.view", "announcements.manage", "tasks.view", "reports.financial.view"]
  }), ["Dashboard", "My Donations", "Members", "Events", "Announcements", "Tasks", "Gallery", "Settings"]);
  assert.equal(labels({ role: "TREASURER", permissions: ["*"] }).includes("UPI Settings"), false);
  assert.equal(labels({ role: "MEMBER", permissions: ["*"] }).includes("UPI Settings"), false);

  const treasurer = getDashboardNavigation({
    role: "TREASURER",
    permissions: ["members.view", "donations.view", "expenses.view", "expenseCategories.manage", "vendors.view", "events.view", "announcements.view", "reports.financial.view"]
  });
  assert.deepEqual(treasurer.map((item) => item.label), [
    "Dashboard", "My Donations", "Members", "Donations", "UPI Verification", "Expenses", "Financial Reports", "Events", "Announcements", "Tasks", "Gallery", "Settings"
  ]);
  assert.equal(treasurer.find((item) => item.label === "Announcements").href, "/dashboard/announcements");

  assert.deepEqual(labels({
    role: "MEMBER",
    permissions: ["announcements.view", "events.view", "profile.view", "responsibilities.view", "committee.view"]
  }), ["Dashboard", "My Donations", "My Profile", "My Tasks", "Announcements", "Events", "Gallery", "Settings"]);
});
