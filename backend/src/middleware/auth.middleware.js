import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { USER_ROLES, User } from "../models/User.js";
import { hasPermission } from "../config/permissions.js";

export function createToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, tokenVersion: user.tokenVersion },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export async function authenticate(req, res, next) {
  try {
    const headerToken = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7)
      : null;
    const token = req.cookies?.pujaconnect_auth || headerToken;

    if (!token) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const payload = jwt.verify(token, env.JWT_SECRET);
    const user = await User.findById(payload.sub).select("+passwordHash");

    if (!user || user.accountStatus !== "ACTIVE" || !user.emailVerified || !USER_ROLES.includes(user.role)) {
      return res.status(401).json({ success: false, message: "Invalid or inactive account" });
    }
    if (payload.tokenVersion !== user.tokenVersion) {
      return res.status(401).json({ success: false, message: "Session is no longer valid" });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, message: "Invalid or expired session" });
    }
    next(error);
  }
}

export function optionalAuthenticate(req, res, next) {
  const headerToken = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : null;
  if (!req.cookies?.pujaconnect_auth && !headerToken) return next();
  return authenticate(req, res, next);
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "You do not have permission" });
    }
    next();
  };
}

export const authenticateUser = authenticate;
export const authorizeRoles = (...roles) => authorize(...roles);

export function authorizePermissions(...permissions) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }
    const allowed = permissions.every((permission) => hasPermission(req.user.role, permission));
    if (!allowed) {
      return res.status(403).json({ success: false, message: "You do not have permission" });
    }
    next();
  };
}
