import "dotenv/config";
import { randomBytes } from "node:crypto";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("127.0.0.1"),
  FRONTEND_URL: z.url().default("http://localhost:5173"),
  BACKEND_URL: z.url().default("http://localhost:4000"),
  DATABASE_URL: z.url().default("postgresql://codeguard:codeguard@localhost:5432/codeguard?schema=public"),
  REDIS_URL: z.url().default("redis://localhost:6379"),
  AI_SERVICE_URL: z.url().default("http://localhost:8000"),
  INTERNAL_SERVICE_TOKEN: z.string().min(32).optional(),
  OPENAI_API_KEY: z.string().default(""),
  OPENAI_MODEL: z.string().default("gpt-4.1-mini"),
  GITHUB_CLIENT_ID: z.string().default(""),
  GITHUB_CLIENT_SECRET: z.string().default(""),
  GITHUB_CALLBACK_URL: z.url().default("http://localhost:4000/api/v1/integrations/github/callback"),
  GITHUB_WEBHOOK_SECRET: z.string().default(""),
  TOKEN_ENCRYPTION_KEY: z.string().default(""),
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  EMAIL_VERIFICATION_REQUIRED: z.enum(["true", "false"]).optional(),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  EMAIL_FROM: z.email().default("no-reply@codeguard.local"),
});

const parsed = schema.parse(process.env);
if (parsed.NODE_ENV === "production" && (!parsed.JWT_ACCESS_SECRET || !parsed.JWT_REFRESH_SECRET)) {
  throw new Error("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are required in production");
}
if (parsed.NODE_ENV === "production" && !parsed.SMTP_HOST) {
  throw new Error("SMTP_HOST is required in production");
}
if (parsed.NODE_ENV === "production" && !parsed.INTERNAL_SERVICE_TOKEN) {
  throw new Error("INTERNAL_SERVICE_TOKEN is required in production");
}
if (parsed.NODE_ENV === "production" && parsed.GITHUB_CLIENT_ID && (!parsed.GITHUB_CLIENT_SECRET || !parsed.TOKEN_ENCRYPTION_KEY)) {
  throw new Error("GITHUB_CLIENT_SECRET and TOKEN_ENCRYPTION_KEY are required when GitHub OAuth is configured");
}

export const env = {
  ...parsed,
  JWT_ACCESS_SECRET: parsed.JWT_ACCESS_SECRET ?? randomBytes(32).toString("base64url"),
  JWT_REFRESH_SECRET: parsed.JWT_REFRESH_SECRET ?? randomBytes(32).toString("base64url"),
  EMAIL_VERIFICATION_REQUIRED: parsed.EMAIL_VERIFICATION_REQUIRED
    ? parsed.EMAIL_VERIFICATION_REQUIRED === "true"
    : parsed.NODE_ENV === "production",
  INTERNAL_SERVICE_TOKEN: parsed.INTERNAL_SERVICE_TOKEN ?? randomBytes(32).toString("base64url"),
};
