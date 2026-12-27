import test from "node:test";
import assert from "node:assert/strict";
import { galleryService, validateGalleryFile, validateGallerySelection } from "../src/services/galleryService.js";

test("gallery selection validates supported media and the per-file size cap", () => {
  assert.equal(validateGalleryFile({ name: "photo.jpeg", type: "image/jpeg", size: 1024 }), null);
  assert.equal(validateGalleryFile({ name: "clip.webm", type: "video/webm", size: 1024 }), null);
  assert.match(validateGalleryFile({ name: "script.html", type: "text/html", size: 100 }), /Choose a JPG/);
  assert.match(validateGalleryFile({ name: "large.png", type: "image/png", size: 10 * 1024 * 1024 + 1 }), /10 MB/);
  const elevenFiles = Array.from({ length: 11 }, (_, index) => ({ name: `photo-${index}.jpg`, type: "image/jpeg", size: 1024 }));
  assert.match(validateGallerySelection(elevenFiles), /no more than 10 files/);
});

test("gallery batch upload sends CSRF credentials and reports upload progress", async () => {
  const originalDocument = globalThis.document;
  const OriginalXMLHttpRequest = globalThis.XMLHttpRequest;
  const progress = [];
  let request;

  class FakeXMLHttpRequest {
    constructor() {
      request = this;
      this.upload = { addEventListener: (name, callback) => { this.uploadListener = callback; } };
      this.listeners = {};
      this.headers = {};
    }

    open(method, url) {
      this.method = method;
      this.url = url;
    }

    setRequestHeader(name, value) {
      this.headers[name] = value;
    }

    addEventListener(name, callback) {
      this.listeners[name] = callback;
    }

    send(body) {
      this.body = body;
      this.status = 201;
      this.responseText = JSON.stringify({
        success: true,
        data: {
          results: [
            { index: 0, fileName: "one.jpg", success: true },
            { index: 1, fileName: "two.webm", success: true }
          ]
        }
      });
      this.uploadListener({ lengthComputable: true, loaded: 1, total: 2 });
      this.uploadListener({ lengthComputable: true, loaded: 2, total: 2 });
      this.listeners.load();
    }
  }

  globalThis.document = { cookie: "pujaconnect_csrf=batch-token" };
  globalThis.XMLHttpRequest = FakeXMLHttpRequest;
  const files = [
    new File(["photo"], "one.jpg", { type: "image/jpeg" }),
    new File(["video"], "two.webm", { type: "video/webm" })
  ];

  try {
    const result = await galleryService.upload(files, (value) => progress.push(value));
    assert.equal(request.method, "POST");
    assert.match(request.url, /\/gallery$/);
    assert.equal(request.withCredentials, true);
    assert.equal(request.headers["X-CSRF-Token"], "batch-token");
    assert.equal(request.body.getAll("files").length, 2);
    assert.equal(request.body.get("batchId").length, 36);
    assert.deepEqual(progress, [50, 100]);
    assert.deepEqual(result.results.map((item) => item.success), [true, true]);
  } finally {
    globalThis.document = originalDocument;
    globalThis.XMLHttpRequest = OriginalXMLHttpRequest;
  }
});

test("gallery batch service preserves per-file failures on a rejected batch", async () => {
  const originalDocument = globalThis.document;
  const OriginalXMLHttpRequest = globalThis.XMLHttpRequest;

  class RejectedXMLHttpRequest {
    constructor() {
      this.upload = { addEventListener() {} };
      this.listeners = {};
    }

    open() {}
    setRequestHeader() {}
    addEventListener(name, callback) { this.listeners[name] = callback; }
    send() {
      this.status = 400;
      this.responseText = JSON.stringify({
        success: false,
        message: "No files were accepted",
        data: { results: [{ index: 0, fileName: "bad.png", success: false, message: "Invalid signature" }] }
      });
      this.listeners.load();
    }
  }

  globalThis.document = { cookie: "pujaconnect_csrf=batch-token" };
  globalThis.XMLHttpRequest = RejectedXMLHttpRequest;
  try {
    await assert.rejects(
      galleryService.upload([new File(["bad"], "bad.png", { type: "image/png" })]),
      (error) => error.data.results[0].success === false
    );
  } finally {
    globalThis.document = originalDocument;
    globalThis.XMLHttpRequest = OriginalXMLHttpRequest;
  }
});
