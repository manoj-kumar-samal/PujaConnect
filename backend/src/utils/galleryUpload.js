import path from "node:path";

export const MAX_GALLERY_FILES = 10;
export const MAX_GALLERY_FILE_SIZE = 10 * 1024 * 1024;

const MIME_TYPES = {
  "image/jpeg": { extension: ".jpg", signature: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  "image/png": { extension: ".png", signature: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/webp": { extension: ".webp", signature: (buffer) => buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" },
  "image/gif": { extension: ".gif", signature: (buffer) => ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6)) },
  "video/mp4": { extension: ".mp4", signature: (buffer) => buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp" },
  "video/webm": { extension: ".webm", signature: (buffer) => buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) }
};

export function inspectGalleryFile(file) {
  if (file.size > MAX_GALLERY_FILE_SIZE) return { error: "Each gallery file must be 10 MB or smaller" };
  if (!file.buffer) return { error: "File content is unavailable" };
  const detected = Object.entries(MIME_TYPES).find(([, fileType]) => fileType.signature(file.buffer));
  if (!detected) return { error: "Unsupported gallery file content" };
  const [mimeType, fileType] = detected;
  if (file.mimetype && file.mimetype !== mimeType && file.mimetype !== "application/octet-stream") {
    return { error: "File content does not match its declared type" };
  }

  const fileName = path.basename(String(file.originalname || "upload").replace(/\\/g, "/")).slice(0, 255);
  return { extension: fileType.extension, fileName, mimeType };
}
