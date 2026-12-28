import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("reset page validates confirmation before API submission and redirects only after success", () => {
  const page = fs.readFileSync(new URL("../src/app/reset-password/page.jsx", import.meta.url), "utf8");
  const submitHandler = page.indexOf("async function handleSubmit");
  const mismatchCheck = page.indexOf("password !== confirmPassword", submitHandler);
  const apiCall = page.indexOf("await resetPassword(token, password)", submitHandler);
  const successState = page.indexOf("setResetSucceeded(true)", apiCall);
  const enableRedirect = page.indexOf("setRedirecting(true)", apiCall);
  const catchStart = page.indexOf("} catch (error) {", apiCall);
  const finallyStart = page.indexOf("} finally {", catchStart);
  const catchBlock = page.slice(catchStart, finallyStart);

  assert.ok(submitHandler >= 0);
  assert.ok(mismatchCheck > submitHandler && mismatchCheck < apiCall);
  assert.ok(successState > apiCall);
  assert.ok(enableRedirect > successState);
  assert.equal(page.includes('name="confirmPassword"'), true);
  assert.match(page, /setTimeout\(\(\) => router\.replace\("\/login"\), 2000\)/);
  assert.equal(page.includes("disabled={loading || resetSucceeded}"), true);
  assert.equal(catchBlock.includes("setRedirecting(true)"), false);
  assert.equal(catchBlock.includes("router.replace"), false);
});
