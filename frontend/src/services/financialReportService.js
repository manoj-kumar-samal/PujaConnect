const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store"
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({ success: false, message: "Unable to load financial report" }));
    const error = new Error(payload.message || "Unable to load financial report");
    error.status = response.status;
    throw error;
  }
  const payload = await response.json();
  return payload.data;
}

function query(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") search.set(key, value);
  });
  return search.toString();
}

export const financialReportService = {
  summary: (params = {}) => request(`/reports/financial/summary?${query(params)}`),
  monthly: (params = {}) => request(`/reports/financial/monthly?${query(params)}`),
  categories: (params = {}) => request(`/reports/financial/categories?${query(params)}`),
  paymentMethods: (params = {}) => request(`/reports/financial/payment-methods?${query(params)}`),
  donations: (params = {}) => request(`/reports/financial/donations?${query(params)}`),
  expenses: (params = {}) => request(`/reports/financial/expenses?${query(params)}`),
  exportUrl: (type, params = {}, format = "csv") => {
    const search = new URLSearchParams({ type, format, ...Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== "")) });
    return `${API_URL}/reports/financial/export?${search.toString()}`;
  }
};
