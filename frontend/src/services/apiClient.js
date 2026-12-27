export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

const MUTATION_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function readCsrfToken() {
  if (typeof document === "undefined") return null;
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("pujaconnect_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("pujaconnect_csrf=".length)) : null;
}

export async function csrfHeaders(method, path) {
  const normalizedMethod = (method || "GET").toUpperCase();
  if (!MUTATION_METHODS.has(normalizedMethod) || typeof document === "undefined") {
    return {};
  }
  if (normalizedMethod === "POST" && path === "/auth/verify-email") return {};

  let token = readCsrfToken();
  if (!token) {
    const response = await fetch(`${API_URL}/health`, { credentials: "include", cache: "no-store" });
    if (!response.ok) throw new Error("Unable to initialize CSRF protection");
    token = readCsrfToken();
  }
  if (!token) throw new Error("CSRF cookie is unavailable to the frontend");
  return { "X-CSRF-Token": token };
}

export function apiMediaUrl(fileUrl) {
  if (!fileUrl || /^https?:\/\//i.test(fileUrl)) return fileUrl;
  if (API_URL.startsWith("/")) return fileUrl;
  return new URL(fileUrl, new URL(API_URL).origin).toString();
}
