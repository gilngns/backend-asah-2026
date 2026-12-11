import { z } from "zod";
import { multiValue } from "../../shared/query.js";

export const listFramesQuery = z.object({
  q: z.string().trim().optional(),
  category: multiValue,
  material: multiValue,
  faceShape: multiValue,
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "name"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
export type ListFramesQuery = z.infer<typeof listFramesQuery>;

export const createFrameBody = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "Gunakan huruf kecil, angka, dan tanda hubung."),
  name: z.string().min(1),
  description: z.string().min(1),
  category: z.string().min(1),
  material: z.string().min(1),
  faceShapes: z.array(z.string()).default([]),
  size: z.string().min(1),
  price: z.number().int().nonnegative(),
  image: z.string().min(1),
  weight: z.string().optional(),
  shape: z.string().optional(),
  style: z.string().min(1),
  color: z.string().optional(),
  gallery: z.array(z.object({ label: z.string(), src: z.string() })).optional(),
  stock: z.number().int().nonnegative().default(10),
  isActive: z.boolean().default(true),
});
export type CreateFrameBody = z.infer<typeof createFrameBody>;

export const updateFrameBody = createFrameBody.omit({ id: true }).partial();
export type UpdateFrameBody = z.infer<typeof updateFrameBody>;
