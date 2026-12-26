const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const csrfCookie = typeof document !== "undefined"
    ? document.cookie.split("; ").find((item) => item.startsWith("pujaconnect_csrf="))
    : null;
  if (csrfCookie && options.method && options.method !== "GET") {
    headers["X-CSRF-Token"] = decodeURIComponent(csrfCookie.split("=")[1]);
  }
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include", cache: "no-store" });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) {
    const error = new Error(payload.message || "Request failed");
    error.status = response.status;
    error.details = payload.details;
    throw error;
  }
  return payload.data;
}

function query(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") search.set(key, value);
  });
  return search.toString();
}

export const announcementService = {
  list: (params = {}) => request(`/announcements?${query(params)}`),
  publicList: (params = {}) => request(`/announcements/public?${query(params)}`),
  publicGet: (id) => request(`/announcements/public/${id}`),
  visible: (params = {}) => request(`/announcements/visible?${query(params)}`),
  get: (id) => request(`/announcements/${id}`),
  visibleGet: (id) => request(`/announcements/visible/${id}`),
  create: (body) => request("/announcements", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/announcements/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  publish: (id) => request(`/announcements/${id}/publish`, { method: "PATCH", body: "{}" }),
  archive: (id) => request(`/announcements/${id}/archive`, { method: "PATCH", body: "{}" }),
  statistics: (id) => request(`/announcements/${id}/statistics`),
  history: (id) => request(`/announcements/${id}/history`)
};

export const notificationService = {
  list: (params = {}) => request(`/notifications?${query(params)}`),
  unreadCount: () => request("/notifications/unread-count"),
  read: (id) => request(`/notifications/${id}/read`, { method: "PATCH", body: "{}" }),
  readAll: () => request("/notifications/read-all", { method: "PATCH", body: "{}" })
};
