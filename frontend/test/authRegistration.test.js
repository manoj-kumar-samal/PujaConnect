import test from "node:test";
import assert from "node:assert/strict";
import { validateRegistration, isValidPassword } from "../src/utils/authValidation.js";
import { getRegistrationOtpState } from "../src/utils/registrationOtp.js";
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

test("pending registration routes to the existing OTP step without implying another email was sent", () => {
  assert.deepEqual(getRegistrationOtpState({
    email: "member@test.local",
    verificationPending: true,
    codeSent: false,
    otpExpired: false,
    attemptsExhausted: false,
    resendAfterSeconds: 37
  }), {
    verificationPending: true,
    otpExpired: false,
    attemptsExhausted: false,
    resendAfterSeconds: 37,
    message: "Email verification is already pending. Enter the code previously sent; no new email was sent."
  });
});

test("expired pending OTP exposes the remaining resend cooldown", () => {
  const state = getRegistrationOtpState({
    verificationPending: true,
    otpExpired: true,
    resendAfterSeconds: 12.2
  });
  assert.equal(state.otpExpired, true);
  assert.equal(state.resendAfterSeconds, 13);
  assert.match(state.message, /cooldown ends/);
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

test("password policy accepts simple passwords from 8 through 128 characters", () => {
  assert.equal(isValidPassword("manoj123"), true);
  assert.equal(isValidPassword("welcome1"), true);
  assert.equal(isValidPassword("password"), true);
  assert.equal(isValidPassword(""), false);
  assert.equal(isValidPassword("1234567"), false);
  assert.equal(isValidPassword("a".repeat(129)), false);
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
