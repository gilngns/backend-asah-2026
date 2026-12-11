import { z } from "zod";

export const listReviewsQuery = z.object({
  frameId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
export type ListReviewsQuery = z.infer<typeof listReviewsQuery>;

export const createReviewBody = z.object({
  frameId: z.string().optional(),
  product: z.string().trim().max(120).optional(),
  rating: z.number().int().min(1).max(5),
  quote: z.string().trim().min(10, "Ulasan minimal 10 karakter.").max(1000),
  city: z.string().trim().max(80).optional(),
});
export type CreateReviewBody = z.infer<typeof createReviewBody>;
