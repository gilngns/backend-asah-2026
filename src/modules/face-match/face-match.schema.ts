import { z } from "zod";

export const analyzeQuery = z.object({
  explain: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => v === "true" || v === "1"),
});

export const recommendBody = z.object({
  shape: z.string().min(1),
  explain: z.boolean().default(false),
});
