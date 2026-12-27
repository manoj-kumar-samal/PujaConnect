import test from "node:test";
import assert from "node:assert/strict";
import { inspectGalleryFile, MAX_GALLERY_FILE_SIZE } from "../src/utils/galleryUpload.js";

test("gallery upload validation recognizes allowed media signatures", () => {
  const supportedFiles = [
    { originalname: "photo.jpg", mimetype: "image/jpeg", buffer: Buffer.from("ffd8ff", "hex"), size: 3, mimeType: "image/jpeg" },
    { originalname: "photo.png", mimetype: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex"), size: 8, mimeType: "image/png" },
    { originalname: "photo.webp", mimetype: "image/webp", buffer: Buffer.from("524946460000000057454250", "hex"), size: 12, mimeType: "image/webp" },
    { originalname: "photo.gif", mimetype: "image/gif", buffer: Buffer.from("474946383961", "hex"), size: 6, mimeType: "image/gif" },
    { originalname: "clip.mp4", mimetype: "video/mp4", buffer: Buffer.from("00000018667479706d703432", "hex"), size: 12, mimeType: "video/mp4" },
    { originalname: "clip.webm", mimetype: "video/webm", buffer: Buffer.from("1a45dfa30000", "hex"), size: 6, mimeType: "video/webm" }
  ];

  for (const file of supportedFiles) {
    const result = inspectGalleryFile(file);
    assert.equal(result.mimeType, file.mimeType, `${file.originalname} should be recognized by content`);
    assert.equal(result.error, undefined);
  }
});

test("gallery upload validation rejects unsupported, spoofed, oversized and path-like files", () => {
  assert.match(inspectGalleryFile({
    originalname: "script.html",
    mimetype: "text/html",
    buffer: Buffer.from("<script>"),
    size: 8
  }).error, /Unsupported/);

  assert.match(inspectGalleryFile({
    originalname: "photo.png",
    mimetype: "image/png",
    buffer: Buffer.from("not a png"),
    size: 9
  }).error, /Unsupported/);

  assert.match(inspectGalleryFile({
    originalname: "large.jpg",
    mimetype: "image/jpeg",
    buffer: Buffer.from("ffd8ff", "hex"),
    size: MAX_GALLERY_FILE_SIZE + 1
  }).error, /10 MB/);

  const sanitized = inspectGalleryFile({
    originalname: "..\\private\\photo.jpg",
    mimetype: "image/jpeg",
    buffer: Buffer.from("ffd8ff", "hex"),
    size: 3
  });
  assert.equal(sanitized.fileName, "photo.jpg");
});
