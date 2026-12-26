const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const csrfCookie = typeof document !== "undefined"
    ? document.cookie.split("; ").find((item) => item.startsWith("pujaconnect_csrf="))
    : null;
  if (csrfCookie && options.method && options.method !== "GET") {
    headers["X-CSRF-Token"] = decodeURIComponent(csrfCookie.split("=")[1]);
  }
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) {
    const error = new Error(payload.message || "Member request failed");
    error.status = response.status;
    error.details = payload.details;
    throw error;
  }
  return payload.data;
}

export const memberService = {
  publicList: () => request("/members/public"),
  list: (params = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") search.set(key, value);
    });
    return request(`/members?${search.toString()}`);
  },
  get: (id) => request(`/members/${id}`),
  create: (body) => request("/members", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/members/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  changeStatus: (id, status) => request(`/members/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  history: (id) => request(`/members/${id}/history`)
};
