import { z } from "zod";

export const chatBody = z.object({
  question: z.string({ error: "Tulis pertanyaannya." }).trim().min(1, "Tulis pertanyaannya.").max(500, "Maksimal 500 karakter."),
  productId: z.string().trim().min(1).max(80).nullish(),
});
export type ChatBody = z.infer<typeof chatBody>;
