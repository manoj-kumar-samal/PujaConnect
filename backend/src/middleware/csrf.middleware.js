import crypto from "node:crypto";

export function ensureCsrfToken(req, res, next) {
  if (!req.cookies?.pujaconnect_csrf) {
    res.cookie("pujaconnect_csrf", crypto.randomBytes(32).toString("hex"), {
      httpOnly: false,
      secure: process.env.COOKIE_SECURE === "true",
      sameSite: process.env.COOKIE_SAME_SITE || "lax",
      path: "/"
    });
  }

  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }

  if (
    req.path === "/api/v1/auth/login" ||
    req.path === "/api/v1/auth/register" ||
    req.path === "/api/v1/auth/forgot-password" ||
    req.path === "/api/v1/auth/reset-password"
    || req.path === "/api/v1/auth/register/resend-otp"
    || req.path === "/api/v1/auth/register/verify-otp"
    || req.path === "/api/v1/auth/verify-email"
  ) {
    return next();
  }

  if (req.headers.authorization?.startsWith("Bearer ")) {
    return next();
  }

  const cookieToken = req.cookies?.pujaconnect_csrf;
  const headerToken = req.headers["x-csrf-token"];
  if (
    !cookieToken ||
    !headerToken ||
    cookieToken.length !== headerToken.length ||
    !crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))
  ) {
    return res.status(403).json({ success: false, message: "Invalid CSRF token" });
  }
  next();
}
