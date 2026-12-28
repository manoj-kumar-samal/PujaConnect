import { API_URL, csrfHeaders } from "./apiClient.js";
const SESSION_MARKER = "pujaconnect_session";

function markerCookieAttributes() {
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  return `Path=/; SameSite=Lax${secure}`;
}

export function hasSessionMarker() {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((item) => item.trim().startsWith(`${SESSION_MARKER}=1`));
}

export function setSessionMarker() {
  if (typeof document === "undefined") return;
  document.cookie = `${SESSION_MARKER}=1; ${markerCookieAttributes()}; Max-Age=604800`;
}

export function clearSessionMarker() {
  if (typeof document === "undefined") return;
  document.cookie = `${SESSION_MARKER}=; ${markerCookieAttributes()}; Max-Age=0`;
}

async function request(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}), ...await csrfHeaders(options.method, path) };
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include"
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
  if (!response.ok) {
    const error = new Error(payload.message || "Request failed");
    error.status = response.status;
    error.code = payload.code;
    error.details = payload.details;
    throw error;
  }
  return payload;
}

export async function login(identifier, password) {
  const payload = await request("/auth/login", {
    method: "POST",
    body: JSON.stringify(identifier.includes("@")
      ? { email: identifier, password }
      : { identifier, password })
  });
  setSessionMarker();
  return payload.data.user;
}

export async function register({ fullName, email, phone, password, confirmPassword }) {
  const payload = await request("/auth/register", {
    method: "POST",
    body: JSON.stringify({ fullName, email, phone, password, confirmPassword })
  });
  return payload.data;
}

export async function resendRegistrationOtp(email) {
  const payload = await request("/auth/register/resend-otp", {
    method: "POST",
    body: JSON.stringify({ email })
  });
  return payload.data;
}

export async function verifyRegistrationOtp(email, otp) {
  const payload = await request("/auth/register/verify-otp", {
    method: "POST",
    body: JSON.stringify({ email, otp })
  });
  setSessionMarker();
  return payload.data.user;
}

export async function updateMyEmail(email) {
  const payload = await request("/auth/me/email", {
    method: "PATCH",
    body: JSON.stringify({ email })
  });
  return payload.data;
}

export async function resendEmailVerification() {
  const payload = await request("/auth/me/email/resend-verification", {
    method: "POST",
    body: JSON.stringify({})
  });
  return payload.data;
}

export async function verifyEmail(token) {
  const payload = await request("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token })
  });
  return payload.data;
}

export async function logout() {
  try {
    await request("/auth/logout", { method: "POST", body: "{}" });
  } finally {
    clearSessionMarker();
  }
}

export async function getCurrentUser() {
  if (!hasSessionMarker()) return null;
  try {
    const payload = await request("/auth/me");
    return payload.data.user;
  } catch (error) {
    if (error.status === 401) {
      clearSessionMarker();
      return null;
    }
    throw error;
  }
}

export async function updateLanguagePreference(preferredLanguage) {
  return request("/auth/me/language", {
    method: "PATCH",
    body: JSON.stringify({ preferredLanguage })
  });
}

export async function forgotPassword(email) {
  return request("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email })
  });
}

export async function resetPassword(token, password) {
  const payload = await request("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password })
  });
  if (payload.success !== true) {
    throw new Error(payload.message || "Password reset was not confirmed");
  }
  clearSessionMarker();
  return payload;
}

export async function changePassword(currentPassword, newPassword, confirmPassword = newPassword) {
  const payload = await request("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
  });
  clearSessionMarker();
  return payload;
}

export async function updateMyProfile(changes) {
  const payload = await request("/auth/me/profile", {
    method: "PATCH",
    body: JSON.stringify(changes)
  });
  return payload.data.user;
}

export async function uploadMyProfilePhoto(file) {
  const form = new FormData();
  form.append("photo", file);
  const response = await fetch(`${API_URL}/auth/me/profile-photo`, {
    method: "POST",
    headers: await csrfHeaders("POST"),
    credentials: "include",
    body: form
  });
  const payload = await response.json().catch(() => ({ success: false, message: "Profile photo upload failed" }));
  if (!response.ok) throw new Error(payload.message || "Profile photo upload failed");
  return payload.data.user;
}

export async function removeMyProfilePhoto() {
  const payload = await request("/auth/me/profile-photo", { method: "DELETE", body: "{}" });
  return payload.data.user;
}

export async function listAccounts(search = "") {
  const query = search ? `?search=${encodeURIComponent(search)}` : "";
  const payload = await request(`/auth/accounts${query}`);
  return payload.data.users;
}

export async function updateAccount(userId, changes) {
  if (!userId) throw new Error("A login User account ID is required");
  if (changes.role !== undefined && !["ADMIN", "TREASURER", "SECRETARY", "MEMBER"].includes(changes.role)) {
    throw new Error("Invalid system role");
  }
  const payload = await request(`/auth/accounts/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: JSON.stringify(changes)
  });
  return payload.data.user;
}

export async function listAuditLogs() {
  const payload = await request("/auth/audit-logs");
  return payload.data.logs;
}
