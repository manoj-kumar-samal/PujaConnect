const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const csrfCookie = typeof document !== "undefined" ? document.cookie.split("; ").find((item) => item.startsWith("pujaconnect_csrf=")) : null;
  if (csrfCookie && options.method && options.method !== "GET") headers["X-CSRF-Token"] = decodeURIComponent(csrfCookie.split("=")[1]);
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include", cache: "no-store" });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) { const error = new Error(payload.message || "Request failed"); error.status = response.status; error.details = payload.details; throw error; }
  return payload.data;
}
function query(params) { const search = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== "") search.set(key, value); }); return search.toString(); }

export const eventService = {
  list: (params = {}) => request(`/events?${query(params)}`),
  publicList: (params = {}) => request(`/events/public?${query(params)}`),
  get: (id) => request(`/events/${id}`),
  publicGet: (id) => request(`/events/public/${id}`),
  create: (body) => request("/events", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/events/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  status: (id, status) => request(`/events/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  tasks: (id) => request(`/events/${id}/tasks`)
};

export const taskService = {
  list: (params = {}) => request(`/tasks?${query(params)}`),
  get: (id) => request(`/tasks/${id}`),
  create: (body) => request("/tasks", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  status: (id, body) => request(`/tasks/${id}/status`, { method: "PATCH", body: JSON.stringify(body) }),
  assign: (id, assignedTo) => request(`/tasks/${id}/assign`, { method: "PATCH", body: JSON.stringify({ assignedTo }) }),
  myTasks: () => request("/tasks/my-tasks"),
  history: (id) => request(`/tasks/${id}/history`),
  stats: () => request("/tasks/stats")
};
