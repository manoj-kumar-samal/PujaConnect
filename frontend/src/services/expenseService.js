const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const csrfCookie = typeof document !== "undefined" ? document.cookie.split("; ").find((item) => item.startsWith("pujaconnect_csrf=")) : null;
  if (csrfCookie && options.method && options.method !== "GET") headers["X-CSRF-Token"] = decodeURIComponent(csrfCookie.split("=")[1]);
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include", cache: "no-store" });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) { const error = new Error(payload.message || "Expense request failed"); error.status = response.status; error.details = payload.details; throw error; }
  return payload.data;
}
function query(params) { const search = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== "") search.set(key, value); }); return search.toString(); }

export const expenseService = {
  list: (params = {}) => request(`/expenses?${query(params)}`),
  stats: () => request("/expenses/stats"),
  get: (id) => request(`/expenses/${id}`),
  create: (body) => request("/expenses", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/expenses/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id) => request(`/expenses/${id}`, { method: "DELETE" }),
  payment: (id, body) => request(`/expenses/${id}/payment`, { method: "PATCH", body: JSON.stringify(body) }),
  history: (id) => request(`/expenses/${id}/history`)
};

export const vendorService = {
  list: (params = {}) => request(`/vendors?${query(params)}`),
  get: (id) => request(`/vendors/${id}`),
  create: (body) => request("/vendors", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/vendors/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  status: (id, isActive) => request(`/vendors/${id}/status`, { method: "PATCH", body: JSON.stringify({ isActive }) }),
  categories: () => request("/expense-categories")
};

export const expenseCategoryService = {
  list: () => request("/expense-categories"),
  create: (body) => request("/expense-categories", { method: "POST", body: JSON.stringify(body) }),
  update: (id, body) => request(`/expense-categories/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  status: (id, isActive) => request(`/expense-categories/${id}/status`, { method: "PATCH", body: JSON.stringify({ isActive }) })
};
