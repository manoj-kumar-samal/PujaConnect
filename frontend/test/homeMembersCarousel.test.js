import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("homepage uses a public active-member carousel with navigation", () => {
  const home = fs.readFileSync(new URL("../src/components/public/HomePageContent.jsx", import.meta.url), "utf8");
  const service = fs.readFileSync(new URL("../src/services/memberService.js", import.meta.url), "utf8");

  assert.equal(home.includes("memberService.publicList"), true);
  assert.equal(home.includes("data-member-card"), true);
  assert.equal(home.includes("scrollMemberPage"), true);
  assert.equal(home.includes("snap-x snap-mandatory"), true);
  assert.equal(home.includes("Previous members"), true);
  assert.equal(home.includes("Next members"), true);
  assert.equal(home.includes("Member carousel pages"), true);
  assert.equal(home.includes("w-full"), true);
  assert.equal(home.includes("min-[360px]:w-[calc((100%-0.75rem)/2)]"), true);
  assert.equal(home.includes("lg:w-[calc((100%-3rem)/4)]"), true);
  assert.equal(home.includes("member.profilePhotoUrl"), true);
  assert.equal(home.includes('["SECRETARY", "TREASURER", "MEMBER"]'), true);
  assert.equal(service.includes('request("/members/public")'), true);
});
