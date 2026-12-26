import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Programs is removed from public navigation and footer menus", () => {
  const header = fs.readFileSync(new URL("../src/components/public/PublicHeader.jsx", import.meta.url), "utf8");
  const footer = fs.readFileSync(new URL("../src/components/public/Footer.jsx", import.meta.url), "utf8");
  assert.equal(header.includes('["programs", "/programs"]'), false);
  assert.equal(footer.includes('href="/programs"'), false);
});
