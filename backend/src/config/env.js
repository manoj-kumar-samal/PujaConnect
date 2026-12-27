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
  OTP_HASH_SECRET: z.string().min(32).optional(),
  JWT_EXPIRES_IN: z.string().default("7d"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  PASSWORD_RESET_EXPIRES_MINUTES: z.coerce.number().int().positive().default(30),
  EXPENSE_ALLOW_SELF_APPROVAL: z.enum(["true", "false"]).default("false"),
  EMAIL_PROVIDER: z.enum(["disabled", "gmail-api"]).default("disabled"),
  GOOGLE_OAUTH_CLIENT_ID: z.string().trim().min(1).optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().trim().min(1).optional(),
  GOOGLE_OAUTH_REFRESH_TOKEN: z.string().trim().min(1).optional(),
  EMAIL_FROM_ADDRESS: z.string().trim().email().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).optional(),
  PUBLIC_WEBSITE_URL: z.string().url().refine((value) => value.startsWith("https://"), "PUBLIC_WEBSITE_URL must use HTTPS")
    .default("https://puja-connect-two.vercel.app"),
  ADMIN_SEED_EMAIL: z.string().email().optional(),
  ADMIN_SEED_PASSWORD: z.string().optional()
}).superRefine((config, context) => {
  if (config.NODE_ENV === "production" && config.EMAIL_PROVIDER !== "gmail-api") {
    context.addIssue({ code: "custom", path: ["EMAIL_PROVIDER"], message: "EMAIL_PROVIDER=gmail-api is required in production for registration verification" });
  }
  if (config.EMAIL_PROVIDER === "gmail-api") {
    if (!config.GOOGLE_OAUTH_CLIENT_ID) {
      context.addIssue({ code: "custom", path: ["GOOGLE_OAUTH_CLIENT_ID"], message: "GOOGLE_OAUTH_CLIENT_ID is required when EMAIL_PROVIDER=gmail-api" });
    }
    if (!config.GOOGLE_OAUTH_CLIENT_SECRET) {
      context.addIssue({ code: "custom", path: ["GOOGLE_OAUTH_CLIENT_SECRET"], message: "GOOGLE_OAUTH_CLIENT_SECRET is required when EMAIL_PROVIDER=gmail-api" });
    }
    if (!config.GOOGLE_OAUTH_REFRESH_TOKEN) {
      context.addIssue({ code: "custom", path: ["GOOGLE_OAUTH_REFRESH_TOKEN"], message: "GOOGLE_OAUTH_REFRESH_TOKEN is required when EMAIL_PROVIDER=gmail-api" });
    }
    if (!config.EMAIL_FROM_ADDRESS) {
      context.addIssue({ code: "custom", path: ["EMAIL_FROM_ADDRESS"], message: "EMAIL_FROM_ADDRESS is required when EMAIL_PROVIDER=gmail-api" });
    }
  }
  if (config.NODE_ENV === "production" && !config.OTP_HASH_SECRET) {
    context.addIssue({ code: "custom", path: ["OTP_HASH_SECRET"], message: "OTP_HASH_SECRET is required in production" });
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment configuration");
}

export const env = parsed.data;
