import { ipKeyGenerator } from "express-rate-limit";

export function rateLimitKeyGenerator(req) {
  return ipKeyGenerator(req.ip);
}
