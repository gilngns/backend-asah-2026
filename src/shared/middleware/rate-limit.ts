import type { Request } from "express";
import { rateLimit, type Options } from "express-rate-limit";

type LimiterOptions = { windowMs: number; limit: number; message: string; skipGet?: boolean };

export function createLimiter({ windowMs, limit, message, skipGet }: LimiterOptions) {
  const options: Partial<Options> = {
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: "rate_limited", message, details: {} } });
    },
  };
  if (skipGet) options.skip = (req: Request) => req.method === "GET";
  return rateLimit(options);
}

export const aiLimiter = createLimiter({
  windowMs: 60_000,
  limit: 20,
  message: "Terlalu banyak permintaan. Tunggu sebentar.",
});
