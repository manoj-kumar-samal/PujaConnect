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
    credentials: "include"
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) {
    const error = new Error(payload.message || "Request failed");
    error.status = response.status;
    error.details = payload.details;
    throw error;
  }
  return payload;
}

export async function login(email, password) {
  const payload = await request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  return payload.data.user;
}

export async function logout() {
  await request("/auth/logout", { method: "POST", body: "{}" });
}

export async function getCurrentUser() {
  const payload = await request("/auth/me");
  return payload.data.user;
}

export async function forgotPassword(email) {
  return request("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email })
  });
}

export async function resetPassword(token, password) {
  return request("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password })
  });
}

export async function changePassword(currentPassword, newPassword) {
  return request("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword })
  });
}
