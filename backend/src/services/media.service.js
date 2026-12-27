import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "../config/env.js";

export function isCloudinaryConfigured(config = env) {
  return Boolean(config.CLOUDINARY_CLOUD_NAME) &&
    Boolean(config.CLOUDINARY_API_KEY) &&
    Boolean(config.CLOUDINARY_API_SECRET);
}

export function generateCloudinarySignature(parameters, apiSecret) {
  if (!apiSecret) throw new Error("Cloudinary signing secret is not configured");
  const signedParameters = Object.entries(parameters)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return crypto.createHash("sha1").update(`${signedParameters}${apiSecret}`).digest("hex");
}

export async function uploadMediaToStorage({ buffer, fileName, mimeType, folder, fetchImpl = fetch }) {
  if (isCloudinaryConfigured()) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = generateCloudinarySignature(
      { folder, timestamp },
      env.CLOUDINARY_API_SECRET
    );
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mimeType }), fileName);
    form.append("api_key", env.CLOUDINARY_API_KEY);
    form.append("timestamp", timestamp);
    form.append("folder", folder);
    form.append("signature", signature);
    const response = await fetchImpl(
      `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/auto/upload`,
      { method: "POST", body: form, signal: AbortSignal.timeout(60_000) }
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.secure_url) throw new Error("Cloudinary rejected the media upload");
    return { url: result.secure_url, provider: "CLOUDINARY", providerPublicId: result.public_id || null };
  }
  if (env.NODE_ENV === "production") {
    throw new Error("Production media storage is not configured. Configure Cloudinary or persistent storage.");
  }
  const directory = path.join(process.cwd(), "uploads", folder);
  await fs.mkdir(directory, { recursive: true });
  const extension = path.extname(fileName) || "";
  const storedName = `${Date.now()}-${crypto.randomBytes(12).toString("hex")}${extension}`;
  const storedPath = path.join(directory, storedName);
  await fs.writeFile(storedPath, buffer, { flag: "wx" });
  return { url: `/uploads/${folder}/${storedName}`, provider: "LOCAL", providerPublicId: storedName };
}

export async function deleteMediaFromStorage(media, fetchImpl = fetch) {
  if (media.provider === "CLOUDINARY" && media.providerPublicId && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = generateCloudinarySignature(
      { public_id: media.providerPublicId, timestamp },
      env.CLOUDINARY_API_SECRET
    );
    const resourceType = media.mediaType === "VIDEO" || media.mimeType?.startsWith("video/")
      ? "video"
      : "image";
    const form = new FormData();
    form.append("public_id", media.providerPublicId);
    form.append("api_key", env.CLOUDINARY_API_KEY);
    form.append("timestamp", timestamp);
    form.append("signature", signature);
    const response = await fetchImpl(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/${resourceType}/destroy`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) throw new Error(`Cloudinary media deletion failed with HTTP ${response.status}`);
  } else if (media.provider === "LOCAL" && typeof media.url === "string" && media.url.startsWith("/uploads/")) {
    await fs.unlink(path.join(process.cwd(), media.url.replace(/^\//, ""))).catch(() => {});
  }
}
