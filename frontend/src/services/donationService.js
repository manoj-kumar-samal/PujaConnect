import { API_URL, csrfHeaders } from "./apiClient.js";

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}), ...await csrfHeaders(options.method) };
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) {
    const error = new Error(payload.message || "Donation request failed");
    error.status = response.status;
    error.details = payload.details;
    throw error;
  }
  return payload.data;
}

export const donationService = {
  list: (params = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") search.set(key, value);
    });
    return request(`/donations?${search.toString()}`);
  },
  stats: () => request("/donations/stats"),
  get: (id) => request(`/donations/${id}`),
  create: (body) => request("/donations", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/donations/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id) => request(`/donations/${id}`, { method: "DELETE" }),
  verify: (id) => request(`/donations/${id}/verify`, { method: "PATCH", body: "{}" }),
  reject: (id, reason) => request(`/donations/${id}/reject`, { method: "PATCH", body: JSON.stringify({ reason }) }),
  receipt: (id) => request(`/donations/${id}/receipt`),
  history: (id) => request(`/donations/${id}/history`)
};
