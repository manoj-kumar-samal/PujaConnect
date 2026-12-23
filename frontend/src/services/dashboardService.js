const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

async function request(path) {
  const response = await fetch(`${API_URL}${path}`, { credentials: "include", cache: "no-store" });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) {
    const error = new Error(payload.message || "Unable to load dashboard");
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

export const dashboardService = {
  summary: () => request("/dashboard/summary"),
  financial: () => request("/dashboard/financial-overview"),
  monthly: () => request("/dashboard/monthly-statistics?months=12"),
  recentTransactions: (page = 1) => request(`/dashboard/recent-transactions?page=${page}&limit=8`),
  upcomingEvents: () => request("/dashboard/upcoming-events?limit=6"),
  announcements: () => request("/dashboard/recent-announcements?limit=6"),
  tasks: () => request("/dashboard/my-tasks?limit=20")
};
