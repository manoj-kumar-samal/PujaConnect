import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().refine(
    (value) => value.startsWith("mongodb+srv://") || value.startsWith("mongodb://"),
    "MONGODB_URI must use mongodb:// or mongodb+srv://"
  ).optional(),
  MONGODB_USERNAME: z.string().min(1),
  MONGODB_PASSWORD: z.string(),
  MONGODB_HOST: z
    .string()
    .min(1)
    .refine(
      (host) => host.endsWith(".mongodb.net") && host !== "127.0.0.1" && host !== "localhost",
      "MONGODB_HOST must be a MongoDB Atlas host"
    ),
  MONGODB_DATABASE: z.string().min(1),
  JWT_SECRET: z.string().min(32).default("development-only-secret-change-before-production"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  PASSWORD_RESET_EXPIRES_MINUTES: z.coerce.number().int().positive().default(30),
  EXPENSE_ALLOW_SELF_APPROVAL: z.enum(["true", "false"]).default("false"),
  ADMIN_SEED_EMAIL: z.string().email().optional(),
  ADMIN_SEED_PASSWORD: z.string().optional()
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment configuration");
}

export const env = parsed.data;
