import test from "node:test";
import assert from "node:assert/strict";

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
  globalThis.fetch = async (_url, options = {}) => ({
    ok: true,
    status: options.method === "POST" ? 200 : 200,
    json: async () => ({ success: true, data: { user: { role: "MEMBER" } } })
  });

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
