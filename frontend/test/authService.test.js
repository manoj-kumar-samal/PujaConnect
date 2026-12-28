import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

function installCookieJar() {
  const jar = new Map();
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      get cookie() {
        return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
      },
      set cookie(value) {
        const [pair, ...attributes] = value.split("; ");
        const [name, cookieValue] = pair.split("=");
        if (attributes.some((attribute) => attribute.startsWith("Max-Age=0"))) jar.delete(name);
        else jar.set(name, cookieValue);
      }
    }
  });
  return () => delete globalThis.document;
}

test("getCurrentUser skips /auth/me without a session marker", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    throw new Error("Unexpected request");
  };

  try {
    const { getCurrentUser } = await import("../src/services/authService.js");
    assert.equal(await getCurrentUser(), null);
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("getCurrentUser validates an authenticated member and admin session", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { getCurrentUser, setSessionMarker } = await import("../src/services/authService.js");
  setSessionMarker();
  const roles = ["MEMBER", "ADMIN"];
  let index = 0;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data: { user: { id: String(index + 1), role: roles[index++] } } })
  });

  try {
    assert.equal((await getCurrentUser()).role, "MEMBER");
    assert.equal((await getCurrentUser()).role, "ADMIN");
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("getCurrentUser clears the marker after an invalid or expired session", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { getCurrentUser, setSessionMarker, hasSessionMarker } = await import("../src/services/authService.js");
  setSessionMarker();
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ success: false, message: "Invalid or expired session" })
  });

  try {
    assert.equal(await getCurrentUser(), null);
    assert.equal(hasSessionMarker(), false);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("getCurrentUser preserves the marker on a non-401 failure", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { getCurrentUser, setSessionMarker, hasSessionMarker } = await import("../src/services/authService.js");
  setSessionMarker();
  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => ({ success: false, message: "Server failure" })
  });

  try {
    await assert.rejects(getCurrentUser(), /Server failure/);
    assert.equal(hasSessionMarker(), true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("login and registration set the marker and logout clears it", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { login, register, logout, hasSessionMarker } = await import("../src/services/authService.js");
  globalThis.fetch = async (url, options = {}) => {
    if (url.endsWith("/health")) document.cookie = "pujaconnect_csrf=auth-csrf-token; Path=/";
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { user: { role: "MEMBER" } } })
    };
  };

  try {
    await login("member@test.local", "StrongPassword1!");
    assert.equal(hasSessionMarker(), true);
    await register({ fullName: "Member", email: "member@test.local", phone: "", password: "StrongPassword1!", confirmPassword: "StrongPassword1!" });
    assert.equal(hasSessionMarker(), true);
    await logout();
    assert.equal(hasSessionMarker(), false);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("profile mutations and photo uploads send the CSRF cookie token", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { updateMyProfile, uploadMyProfilePhoto, removeMyProfilePhoto } = await import("../src/services/authService.js");
  document.cookie = "pujaconnect_csrf=profile-csrf-token; Path=/";
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { user: { id: "member-1" } } })
    };
  };

  try {
    await updateMyProfile({ fullName: "Member" });
    await uploadMyProfilePhoto(new Blob(["photo"], { type: "image/png" }));
    await removeMyProfilePhoto();
    assert.deepEqual(requests.map(({ options }) => options.method), ["PATCH", "POST", "DELETE"]);
    for (const { options } of requests) {
      assert.equal(options.headers["X-CSRF-Token"], "profile-csrf-token");
      assert.equal(options.credentials, "include");
    }
    assert.match(requests[1].url, /\/auth\/me\/profile-photo$/);
    assert.equal(requests[1].options.body instanceof FormData, true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("email verification posts directly without bootstrapping a CSRF cookie", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { verifyEmail } = await import("../src/services/authService.js");
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { email: "member@example.test" } })
    };
  };

  try {
    const result = await verifyEmail("verification-token");
    assert.deepEqual(result, { email: "member@example.test" });
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /\/auth\/verify-email$/);
    assert.equal(requests[0].options.method, "POST");
    assert.deepEqual(JSON.parse(requests[0].options.body), { token: "verification-token" });
    assert.equal("X-CSRF-Token" in requests[0].options.headers, false);
    assert.equal(requests[0].options.credentials, "include");
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("registration and OTP resend/verification use email and keep the code out of responses", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { register, resendRegistrationOtp, verifyRegistrationOtp } = await import("../src/services/authService.js");
  document.cookie = "pujaconnect_csrf=registration-csrf; Path=/";
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 202,
      json: async () => ({
        success: true,
        data: url.endsWith("/auth/register/verify-otp")
          ? { user: { id: "member-1", emailVerified: true } }
          : { expiresInSeconds: 300 }
      })
    };
  };

  try {
    await register({
      fullName: "Member",
      email: "member@example.test",
      phone: "",
      password: "StrongPassword1!",
      confirmPassword: "StrongPassword1!"
    });
    await resendRegistrationOtp("member@example.test");
    const user = await verifyRegistrationOtp("member@example.test", "123456");

    assert.deepEqual(requests.map(({ url }) => url.split("/api/v1")[1]), [
      "/auth/register",
      "/auth/register/resend-otp",
      "/auth/register/verify-otp"
    ]);
    assert.deepEqual(JSON.parse(requests[0].options.body), {
      fullName: "Member",
      email: "member@example.test",
      phone: "",
      password: "StrongPassword1!",
      confirmPassword: "StrongPassword1!"
    });
    assert.deepEqual(JSON.parse(requests[1].options.body), { email: "member@example.test" });
    assert.deepEqual(JSON.parse(requests[2].options.body), { email: "member@example.test", otp: "123456" });
    assert.equal(requests[2].options.headers["X-CSRF-Token"], "registration-csrf");
    assert.deepEqual(user, { id: "member-1", emailVerified: true });
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("register returns pending-verification details so the page can resume OTP entry", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { register } = await import("../src/services/authService.js");
  document.cookie = "pujaconnect_csrf=registration-csrf; Path=/";
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 202,
      json: async () => ({
        success: true,
        code: "EMAIL_VERIFICATION_PENDING",
        message: "Email verification is pending.",
        data: {
          email: "member@example.test",
          verificationPending: true,
          codeSent: false,
          otpExpired: false,
          resendAfterSeconds: 0
        }
      })
    };
  };

  try {
    const result = await register({
      fullName: "Changed Name",
      email: " MEMBER@example.test ",
      phone: "",
      password: "DifferentPassword2!",
      confirmPassword: "DifferentPassword2!"
    });

    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /\/auth\/register$/);
    assert.equal(result.verificationPending, true);
    assert.equal(result.codeSent, false);
    assert.equal(result.email, "member@example.test");
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("forgot and reset password call the matching APIs and clear the session marker after reset", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { forgotPassword, resetPassword, setSessionMarker, hasSessionMarker } = await import("../src/services/authService.js");
  document.cookie = "pujaconnect_csrf=reset-csrf; Path=/";
  setSessionMarker();
  const requests = [];
  const confirmationMessage = "Password reset instructions have been sent to m****l@gmail.com. Please check your inbox and spam folder. The reset link expires in 30 minutes.";
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, message: confirmationMessage })
    };
  };

  try {
    const forgotResult = await forgotPassword("member@example.test");
    assert.equal(forgotResult.message, confirmationMessage);
    assert.equal(hasSessionMarker(), true);
    await resetPassword("opaque-reset-token", "NewStrongPassword2!");
    assert.equal(hasSessionMarker(), false);
    assert.match(requests[0].url, /\/auth\/forgot-password$/);
    assert.deepEqual(JSON.parse(requests[0].options.body), { email: "member@example.test" });
    assert.match(requests[1].url, /\/auth\/reset-password$/);
    assert.deepEqual(JSON.parse(requests[1].options.body), {
      token: "opaque-reset-token",
      password: "NewStrongPassword2!"
    });
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});

test("forgot-password page displays the backend message and reset password fields have show/hide controls", () => {
  const forgotPage = fs.readFileSync(new URL("../src/app/forgot-password/page.jsx", import.meta.url), "utf8");
  const resetPage = fs.readFileSync(new URL("../src/app/reset-password/page.jsx", import.meta.url), "utf8");
  assert.equal(forgotPage.includes("setMessage(payload.message)"), true);
  assert.equal(forgotPage.includes('setMessage(t("auth.resetRequestError"))'), true);
  assert.equal(resetPage.includes('name="confirmPassword"'), true);
  assert.equal(resetPage.includes("setShowPassword((value) => !value)"), true);
  assert.equal(resetPage.includes("setShowConfirmPassword((value) => !value)"), true);
  assert.equal(resetPage.includes('type={showPassword ? "text" : "password"}'), true);
  assert.equal(resetPage.includes('type={showConfirmPassword ? "text" : "password"}'), true);
});

test("reset password rejects an unconfirmed response and preserves the session marker", async () => {
  const originalFetch = globalThis.fetch;
  const restoreDocument = installCookieJar();
  const { resetPassword, setSessionMarker, hasSessionMarker } = await import("../src/services/authService.js");
  document.cookie = "pujaconnect_csrf=reset-csrf; Path=/";
  setSessionMarker();
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ success: false, message: "Reset was not confirmed" })
  });

  try {
    await assert.rejects(resetPassword("opaque-reset-token", "welcome123"), /Reset was not confirmed/);
    assert.equal(hasSessionMarker(), true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreDocument();
  }
});
