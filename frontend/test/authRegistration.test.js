import test from "node:test";
import assert from "node:assert/strict";
import { validateRegistration, isStrongPassword } from "../src/utils/authValidation.js";
import { canChangeRole, getRoleOptions } from "../src/utils/accountRoles.js";

test("registration validation accepts email-only registration", () => {
  assert.deepEqual(validateRegistration({
    fullName: "Test Member",
    email: "member@test.local",
    phone: "",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  }), {});
});

test("registration validation accepts an optional valid mobile number", () => {
  assert.deepEqual(validateRegistration({
    fullName: "Test Member",
    email: "member@test.local",
    phone: "9876543210",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  }), {});
});

test("registration validation requires a valid email and rejects an invalid optional mobile number", () => {
  const missingEmail = validateRegistration({
    fullName: "Test Member",
    email: "",
    phone: "",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  });
  assert.ok(missingEmail.email);
  const invalidMobile = validateRegistration({
    fullName: "Test Member",
    email: "member@test.local",
    phone: "123",
    password: "StrongPassword1!",
    confirmPassword: "StrongPassword1!"
  });
  assert.ok(invalidMobile.phone);
});

test("registration validation rejects invalid email, weak password and mismatched confirmation", () => {
  const errors = validateRegistration({
    fullName: "T",
    email: "invalid",
    phone: "123",
    password: "weak",
    confirmPassword: "different"
  });
  assert.ok(errors.fullName);
  assert.ok(errors.email);
  assert.ok(errors.phone);
  assert.ok(errors.password);
  assert.ok(errors.confirmPassword);
});

test("password policy matches the backend requirements", () => {
  assert.equal(isStrongPassword("StrongPassword1!"), true);
  assert.equal(isStrongPassword("weakpassword"), false);
});

test("admin role changes allow assignments among Member, Treasurer and Secretary", () => {
  assert.equal(canChangeRole("MEMBER", "TREASURER"), true);
  assert.equal(canChangeRole("MEMBER", "SECRETARY"), true);
  assert.equal(canChangeRole("TREASURER", "MEMBER"), true);
  assert.equal(canChangeRole("SECRETARY", "MEMBER"), true);
  assert.equal(canChangeRole("TREASURER", "SECRETARY"), true);
  assert.equal(canChangeRole("ADMIN", "MEMBER"), false);
  assert.deepEqual(getRoleOptions("MEMBER"), ["MEMBER", "TREASURER", "SECRETARY"]);
  assert.deepEqual(getRoleOptions("TREASURER"), ["MEMBER", "TREASURER", "SECRETARY"]);
  assert.deepEqual(getRoleOptions("SECRETARY"), ["MEMBER", "TREASURER", "SECRETARY"]);
});
