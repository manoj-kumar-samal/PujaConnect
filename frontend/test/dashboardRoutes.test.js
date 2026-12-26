import test from "node:test";
import assert from "node:assert/strict";
import { DASHBOARD_ROLES, getDashboardRoute } from "../src/utils/dashboardRoutes.js";

test("every supported role lands on the existing shared dashboard", () => {
  for (const role of ["ADMIN", "TREASURER", "SECRETARY", "MEMBER"]) {
    assert.equal(getDashboardRoute(role), "/dashboard");
  }
});

test("dashboard role guard includes every supported role", () => {
  assert.deepEqual(DASHBOARD_ROLES, [
    "ADMIN",
    "TREASURER",
    "SECRETARY",
    "MEMBER"
  ]);
});

test("unsupported roles cannot resolve a dashboard route", () => {
  assert.equal(getDashboardRoute("VOLUNTEER"), null);
  assert.equal(getDashboardRoute("OWNER"), null);
});
