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
  history: (id) => request(`/donations/${id}/history`),
  mine: (params = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") search.set(key, value);
    });
    return request(`/donations/mine?${search.toString()}`);
  },
  publicBankAccount: () => request("/donations/public/bank-account"),
  publicUpiSettings: () => request("/donations/public/upi-settings"),
  publicSubmit: (body) => request("/donations/public", { method: "POST", body: JSON.stringify(body) }),
  upiSettings: () => request("/donations/upi-settings"),
  createUpiSettings: (body) => request("/donations/upi-settings", { method: "POST", body: JSON.stringify(body) }),
  updateUpiSettings: (id, body) => request(`/donations/upi-settings/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  activateUpiSettings: (id) => request(`/donations/upi-settings/${id}/activate`, { method: "POST", body: "{}" }),
  deactivateUpiSettings: (id) => request(`/donations/upi-settings/${id}/deactivate`, { method: "POST", body: "{}" }),
  bankAccounts: () => request("/donations/bank-accounts"),
  createBankAccount: (body) => request("/donations/bank-accounts", { method: "POST", body: JSON.stringify(body) }),
  updateBankAccount: (id, body) => request(`/donations/bank-accounts/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  activateBankAccount: (id) => request(`/donations/bank-accounts/${id}/activate`, { method: "POST", body: "{}" }),
  deactivateBankAccount: (id) => request(`/donations/bank-accounts/${id}/deactivate`, { method: "POST", body: "{}" }),
  retryReceipt: (id) => request(`/donations/${id}/receipt/retry`, { method: "POST", body: "{}" }),
  async downloadReceipt(id) {
    const response = await fetch(`${API_URL}/donations/${id}/receipt.pdf`, { credentials: "include", cache: "no-store" });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.message || "Receipt download failed");
    }
    return response.blob();
  }
};
