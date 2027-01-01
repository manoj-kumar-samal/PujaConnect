import test from "node:test";
import assert from "node:assert/strict";
import { ensureCsrfToken } from "../src/middleware/csrf.middleware.js";

function runMiddleware({ method, path = "/api/v1/test", cookieToken, headerToken, authorization }) {
  const req = {
    method,
    path,
    cookies: cookieToken ? { pujaconnect_csrf: cookieToken } : {},
    headers: {
      ...(headerToken ? { "x-csrf-token": headerToken } : {}),
      ...(authorization ? { authorization } : {})
    }
  };
  const result = { next: false, cookie: null, statusCode: null, payload: null };
  const res = {
    cookie(name, value, options) {
      result.cookie = { name, value, options };
      return this;
    },
    status(statusCode) {
      result.statusCode = statusCode;
      return this;
    },
    json(payload) {
      result.payload = payload;
      return this;
    }
  };

  ensureCsrfToken(req, res, () => {
    result.next = true;
  });
  return result;
}

test("issues a JavaScript-readable CSRF cookie on the initial safe request", () => {
  const result = runMiddleware({ method: "GET" });

  assert.equal(result.next, true);
  assert.equal(result.cookie.name, "pujaconnect_csrf");
  assert.match(result.cookie.value, /^[a-f0-9]{64}$/);
  assert.equal(result.cookie.options.httpOnly, false);
  assert.equal(result.cookie.options.path, "/");
});

test("issues a CSRF cookie during login so later mutations can send its token", () => {
  const result = runMiddleware({ method: "POST", path: "/api/v1/auth/login" });

  assert.equal(result.next, true);
  assert.equal(result.cookie.name, "pujaconnect_csrf");
});

test("rejects protected mutations without a matching CSRF cookie and header", () => {
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    const result = runMiddleware({ method });
    assert.equal(result.statusCode, 403, `${method} must reject missing CSRF credentials`);
    assert.equal(result.payload.message, "Invalid CSRF token");
  }
});

test("accepts protected mutations only when the header matches the CSRF cookie", () => {
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    assert.equal(runMiddleware({ method, cookieToken: "matching-token", headerToken: "matching-token" }).next, true);
    assert.equal(runMiddleware({ method, cookieToken: "cookie-token", headerToken: "wrong-token" }).statusCode, 403);
  }
});

test("skips CSRF comparison for Bearer-authenticated protected mutations", () => {
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    assert.equal(runMiddleware({ method, authorization: "Bearer mobile-token" }).next, true);
  }
});

test("requires CSRF validation for logout", () => {
  assert.equal(runMiddleware({ method: "POST", path: "/api/v1/auth/logout" }).statusCode, 403);
});

test("allows public email verification without CSRF but keeps email changes protected", () => {
  const verification = runMiddleware({ method: "POST", path: "/api/v1/auth/verify-email" });
  assert.equal(verification.next, true);

  const emailChange = runMiddleware({ method: "PATCH", path: "/api/v1/auth/me/email" });
  assert.equal(emailChange.statusCode, 403);
});
