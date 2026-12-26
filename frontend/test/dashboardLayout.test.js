import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("dashboard reuses the website header and dashboard navigation", () => {
  const layout = fs.readFileSync(new URL("../src/components/layout/DashboardLayout.jsx", import.meta.url), "utf8");
  const header = fs.readFileSync(new URL("../src/components/public/PublicHeader.jsx", import.meta.url), "utf8");
  const gallery = fs.readFileSync(new URL("../src/components/public/GalleryGrid.jsx", import.meta.url), "utf8");

  assert.equal(layout.includes("PublicLayout"), true);
  assert.equal(layout.includes("<aside"), false);
  assert.equal(layout.includes("notificationBell"), false);
  assert.equal(layout.includes("getDashboardNavigation"), true);
  assert.equal(layout.includes("Dashboard navigation"), true);
  assert.equal(layout.includes("aria-current"), true);
  assert.equal(layout.includes("280ms"), true);
  assert.equal(layout.includes("prefers-reduced-motion"), true);
  assert.equal(gallery.includes("galleryService.upload"), true);
  assert.equal(gallery.includes("galleryService.list"), true);
  assert.equal(fs.existsSync(new URL("../src/app/dashboard/gallery/page.jsx", import.meta.url)), true);
});
