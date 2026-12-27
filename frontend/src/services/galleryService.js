import { API_URL, apiMediaUrl, csrfHeaders } from "./apiClient.js";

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

export function galleryMediaUrl(fileUrl) {
  return apiMediaUrl(fileUrl);
}

export const galleryService = {
  publicList: () => request("/gallery/public"),
  list: (params = {}) => request(`/gallery?${new URLSearchParams(params)}`),
  upload: (file) => {
    const body = new FormData();
    body.append("file", file);
    return request("/gallery", { method: "POST", body });
  },
  moderate: (id, status, rejectionReason) => request(`/gallery/${id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, rejectionReason })
  }),
  remove: (id) => request(`/gallery/${id}`, { method: "DELETE" })
};
