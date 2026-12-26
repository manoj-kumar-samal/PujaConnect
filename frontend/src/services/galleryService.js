const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

function csrfHeaders() {
  const csrfCookie = typeof document !== "undefined"
    ? document.cookie.split("; ").find((item) => item.startsWith("pujaconnect_csrf="))
    : null;
  return csrfCookie ? { "X-CSRF-Token": decodeURIComponent(csrfCookie.split("=")[1]) } : {};
}

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), ...csrfHeaders() },
    credentials: "include",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) throw new Error(payload.message || "Gallery request failed");
  return payload.data;
}

export function galleryMediaUrl(fileUrl) {
  if (!fileUrl || /^https?:\/\//i.test(fileUrl)) return fileUrl;
  return new URL(fileUrl, new URL(API_URL).origin).toString();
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
