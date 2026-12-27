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
  SMS_PROVIDER: z.enum(["disabled", "msg91"]).default("disabled"),
  MSG91_AUTH_KEY: z.string().trim().min(1).optional(),
  MSG91_NOTIFICATION_FLOW_ID: z.string().trim().min(1).optional(),
  MSG91_OTP_FLOW_ID: z.string().trim().min(1).optional(),
  EMAIL_PROVIDER: z.enum(["disabled", "gmail"]).default("disabled"),
  GMAIL_SMTP_USER: z.string().trim().email().optional(),
  GMAIL_SMTP_APP_PASSWORD: z.string().trim().min(1).optional(),
  EMAIL_FROM_ADDRESS: z.string().trim().email().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).optional(),
  PUBLIC_WEBSITE_URL: z.string().url().refine((value) => value.startsWith("https://"), "PUBLIC_WEBSITE_URL must use HTTPS")
    .default("https://puja-connect-two.vercel.app"),
  ADMIN_SEED_EMAIL: z.string().email().optional(),
  ADMIN_SEED_PASSWORD: z.string().optional()
}).superRefine((config, context) => {
  if (config.SMS_PROVIDER === "msg91") {
    if (!config.MSG91_AUTH_KEY) {
      context.addIssue({ code: "custom", path: ["MSG91_AUTH_KEY"], message: "MSG91_AUTH_KEY is required when SMS_PROVIDER=msg91" });
    }
    if (!config.MSG91_NOTIFICATION_FLOW_ID) {
      context.addIssue({ code: "custom", path: ["MSG91_NOTIFICATION_FLOW_ID"], message: "MSG91_NOTIFICATION_FLOW_ID is required when SMS_PROVIDER=msg91" });
    }
    if (!config.MSG91_OTP_FLOW_ID) {
      context.addIssue({ code: "custom", path: ["MSG91_OTP_FLOW_ID"], message: "MSG91_OTP_FLOW_ID is required when SMS_PROVIDER=msg91" });
    }
  }
  if (config.EMAIL_PROVIDER === "gmail") {
    if (!config.GMAIL_SMTP_USER) {
      context.addIssue({ code: "custom", path: ["GMAIL_SMTP_USER"], message: "GMAIL_SMTP_USER is required when EMAIL_PROVIDER=gmail" });
    }
    if (!config.GMAIL_SMTP_APP_PASSWORD) {
      context.addIssue({ code: "custom", path: ["GMAIL_SMTP_APP_PASSWORD"], message: "GMAIL_SMTP_APP_PASSWORD is required when EMAIL_PROVIDER=gmail" });
    }
    if (!config.EMAIL_FROM_ADDRESS) {
      context.addIssue({ code: "custom", path: ["EMAIL_FROM_ADDRESS"], message: "EMAIL_FROM_ADDRESS is required when EMAIL_PROVIDER=gmail" });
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
