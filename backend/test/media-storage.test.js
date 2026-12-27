import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.MONGODB_USERNAME = "test";
process.env.MONGODB_PASSWORD = "test";
process.env.MONGODB_HOST = "test.mongodb.net";
process.env.MONGODB_DATABASE = "test";
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test-api-key";
process.env.CLOUDINARY_API_SECRET = "test-api-secret";

const {
  deleteMediaFromStorage,
  generateCloudinarySignature,
  isCloudinaryConfigured,
  uploadMediaToStorage
} = await import("../src/services/media.service.js");

function providerSignature(parameters, secret) {
  const signedParameters = Object.keys(parameters)
    .sort()
    .map((key) => `${key}=${parameters[key]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${signedParameters}${secret}`).digest("hex");
}

test("Cloudinary is configured using the cloud name, API key and API secret", () => {
  assert.equal(isCloudinaryConfigured({
    CLOUDINARY_CLOUD_NAME: "cloud",
    CLOUDINARY_API_KEY: "key",
    CLOUDINARY_API_SECRET: "secret"
  }), true);
  assert.equal(isCloudinaryConfigured({
    CLOUDINARY_CLOUD_NAME: "cloud",
    CLOUDINARY_API_KEY: "key"
  }), false);
});

test("image and video uploads use backend-generated signatures and never send the API secret", async () => {
  const uploads = [];
  for (const [fileName, mimeType] of [
    ["photo.png", "image/png"],
    ["clip.mp4", "video/mp4"]
  ]) {
    const stored = await uploadMediaToStorage({
      buffer: Buffer.from("test-media"),
      fileName,
      mimeType,
      folder: "gallery",
      fetchImpl: async (url, options) => {
        assert.equal(url, "https://api.cloudinary.com/v1_1/test-cloud/auto/upload");
        const form = options.body;
        const timestamp = form.get("timestamp");
        const signature = form.get("signature");
        const file = form.get("file");
        assert.equal(form.get("api_key"), "test-api-key");
        assert.equal(form.get("folder"), "gallery");
        assert.equal(form.has("upload_preset"), false);
        assert.equal(form.has("api_secret"), false);
        assert.equal(signature, providerSignature({ folder: "gallery", timestamp }, "test-api-secret"));
        assert.notEqual(signature, providerSignature({ folder: "gallery", timestamp }, "wrong-secret"));
        assert.equal(file.type, mimeType);
        uploads.push({ mimeType, fileType: file.type });
        return {
          ok: true,
          json: async () => ({ secure_url: `https://res.cloudinary.com/test-cloud/${fileName}`, public_id: fileName })
        };
      }
    });
    assert.equal(stored.provider, "CLOUDINARY");
    assert.match(stored.url, /^https:\/\/res\.cloudinary\.com\//);
  }
  assert.deepEqual(uploads.map((upload) => upload.fileType), ["image/png", "video/mp4"]);
});

test("Cloudinary rejects an invalid signature without marking an upload successful", async () => {
  await assert.rejects(
    uploadMediaToStorage({
      buffer: Buffer.from("test-media"),
      fileName: "photo.png",
      mimeType: "image/png",
      folder: "gallery",
      fetchImpl: async (_url, options) => {
        const form = options.body;
        assert.notEqual(
          form.get("signature"),
          providerSignature(
            { folder: form.get("folder"), timestamp: form.get("timestamp") },
            "wrong-secret"
          )
        );
        return { ok: false, status: 401, json: async () => ({ error: { message: "Invalid signature" } }) };
      }
    }),
    /Cloudinary rejected/
  );
});

test("Cloudinary deletion uses a signed request and video resource type for videos", async () => {
  let deletionUrl;
  await deleteMediaFromStorage({
    provider: "CLOUDINARY",
    providerPublicId: "gallery/clip",
    mediaType: "VIDEO"
  }, async (url, options) => {
    deletionUrl = url;
    const form = options.body;
    assert.equal(form.get("public_id"), "gallery/clip");
    assert.equal(form.get("api_key"), "test-api-key");
    assert.equal(form.get("signature"), providerSignature({
      public_id: "gallery/clip",
      timestamp: form.get("timestamp")
    }, "test-api-secret"));
    return { ok: true };
  });
  assert.equal(deletionUrl, "https://api.cloudinary.com/v1_1/test-cloud/video/destroy");
});

test("signature generation rejects a missing signing secret", () => {
  assert.throws(() => generateCloudinarySignature({ timestamp: "1" }, ""), /secret/);
});
