import { API_URL, apiMediaUrl, csrfHeaders } from "./apiClient.js";

export const MAX_GALLERY_FILES = 10;
export const MAX_GALLERY_FILE_SIZE = 10 * 1024 * 1024;

const ACCEPTED_EXTENSIONS = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  gif: ["image/gif"],
  mp4: ["video/mp4"],
  webm: ["video/webm"]
};

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), ...await csrfHeaders(options.method) },
    credentials: "include",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) throw new Error(payload.message || "Gallery request failed");
  return payload.data;
}

function validateGalleryFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const acceptedTypes = ACCEPTED_EXTENSIONS[extension];
  if (!acceptedTypes || (file.type && file.type !== "application/octet-stream" && !acceptedTypes.includes(file.type))) {
    return "Choose a JPG, PNG, WebP, GIF, MP4 or WebM file.";
  }
  if (file.size > MAX_GALLERY_FILE_SIZE) return "Each gallery file must be 10 MB or smaller.";
  return null;
}

export function validateGallerySelection(files, currentFileCount = 0) {
  if (currentFileCount + files.length > MAX_GALLERY_FILES) return `Choose no more than ${MAX_GALLERY_FILES} files per batch.`;
  const invalid = files.find((file) => validateGalleryFile(file));
  return invalid ? validateGalleryFile(invalid) : null;
}

async function uploadFiles(selectedFiles, onProgress) {
  const files = Array.isArray(selectedFiles) ? selectedFiles : [selectedFiles];
  if (files.length === 0) throw new Error("Choose at least one file to upload.");
  if (files.length > MAX_GALLERY_FILES) throw new Error(`Choose no more than ${MAX_GALLERY_FILES} files per batch.`);

  const form = new FormData();
  files.forEach((file) => form.append("files", file, file.name));
  form.append("batchId", crypto.randomUUID());
  const headers = await csrfHeaders("POST");

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/gallery`);
    xhr.withCredentials = true;
    Object.entries(headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener("load", () => {
      let payload;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error("Invalid server response"));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const error = new Error(payload.message || "Gallery upload failed");
        error.status = xhr.status;
        error.data = payload.data;
        reject(error);
        return;
      }
      resolve(payload.data);
    });
    xhr.addEventListener("error", () => reject(new Error("Gallery upload could not reach the server")));
    xhr.addEventListener("abort", () => reject(new Error("Gallery upload was cancelled")));
    xhr.send(form);
  });
}

export function galleryMediaUrl(fileUrl) {
  return apiMediaUrl(fileUrl);
}

export { validateGalleryFile };

export const galleryService = {
  publicList: () => request("/gallery/public"),
  list: (params = {}) => request(`/gallery?${new URLSearchParams(params)}`),
  upload: uploadFiles,
  moderate: (id, status, rejectionReason) => request(`/gallery/${id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, rejectionReason })
  }),
  remove: (id) => request(`/gallery/${id}`, { method: "DELETE" })
};
