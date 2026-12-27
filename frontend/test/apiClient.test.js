import test from "node:test";
import assert from "node:assert/strict";
import { csrfHeaders } from "../src/services/apiClient.js";

test("copies the readable CSRF cookie token to all supported mutation headers", async () => {
  const originalDocument = globalThis.document;
  globalThis.document = { cookie: "pujaconnect_csrf=csrf-token; pujaconnect_session=1" };

  try {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      assert.deepEqual(await csrfHeaders(method), { "X-CSRF-Token": "csrf-token" });
    }
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("bootstraps a CSRF cookie when missing and skips safe methods", async () => {
  const originalDocument = globalThis.document;
  const originalFetch = globalThis.fetch;
  globalThis.document = {
    cookie: "pujaconnect_session=1",
    set cookie(value) {
      this._cookie = value;
    },
    get cookie() {
      return this._cookie || "pujaconnect_session=1";
    }
  };
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    requests += 1;
    assert.match(url, /\/health$/);
    assert.equal(options.credentials, "include");
    globalThis.document._cookie = "pujaconnect_csrf=bootstrapped-token";
    return { ok: true };
  };

  try {
    assert.deepEqual(await csrfHeaders("GET"), {});
    assert.deepEqual(await csrfHeaders("HEAD"), {});
    assert.equal(requests, 0);
    assert.deepEqual(await csrfHeaders("POST", "/auth/verify-email"), {});
    assert.equal(requests, 0);
    assert.deepEqual(await csrfHeaders("POST", "/auth/me/email"), { "X-CSRF-Token": "bootstrapped-token" });
    assert.equal(requests, 1);
    assert.deepEqual(await csrfHeaders("PATCH", "/auth/verify-email"), { "X-CSRF-Token": "bootstrapped-token" });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});
