import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("contact location preview uses the exact committee coordinates", () => {
  const source = fs.readFileSync(new URL("../src/components/public/ContactPageContent.jsx", import.meta.url), "utf8");

  assert.equal(source.includes("20.607169"), true);
  assert.equal(source.includes("86.623470"), true);
  assert.equal(source.includes("Palapatana, Odisha 754217, India"), true);
  assert.equal(source.includes("openstreetmap.org/export/embed.html"), true);
  assert.equal(source.includes("marker=20.607169%2C86.623470"), true);
  assert.equal(source.includes("google.com/maps/dir"), true);
  assert.equal(source.includes("destination=20.607169%2C86.623470"), true);
  assert.equal(source.includes("<iframe"), true);
  assert.equal(source.includes("target=\"_blank\""), true);
  assert.equal(source.includes("h-[280px]"), true);
  assert.equal(source.includes("sm:h-[320px]"), true);
  assert.equal(source.includes("lg:h-[300px]"), true);
  assert.equal(source.includes("block h-full w-full"), true);
});
