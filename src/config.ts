import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().default(4000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET minimal 32 karakter"),
  JWT_EXPIRES_IN: z.string().default("7d"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  AI_SERVICE_URL: z.string().url().default("http://localhost:8000"),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  AI_OCR_ENGINE: z.enum(["auto", "groq", "local"]).default("auto"),
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  MAIL_FROM: z.string().default(""),
  SHIPPING_COST: z.coerce.number().int().nonnegative().default(20000),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(8),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Konfigurasi .env tidak valid:");
  for (const issue of parsed.error.issues) console.error(`- ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}
const env = parsed.data;

export const config = {
  port: env.PORT,
  env: env.NODE_ENV,
  databaseUrl: env.DATABASE_URL,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  corsOrigins: env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
  aiServiceUrl: env.AI_SERVICE_URL.replace(/\/$/, ""),
  aiTimeoutMs: env.AI_TIMEOUT_MS,
  aiOcrEngine: env.AI_OCR_ENGINE,
  smtp: {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.MAIL_FROM || `Optik ABC <${env.SMTP_USER}>`,
  },
  shippingCost: env.SHIPPING_COST,
  maxUploadBytes: Math.round(env.MAX_UPLOAD_MB * 1024 * 1024),
};
