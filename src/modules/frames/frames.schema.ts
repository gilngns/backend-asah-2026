import { z } from "zod";
import { multiValue } from "../../shared/query.js";
import { SHAPE_LABELS } from "../face-match/face-shapes.js";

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

export const FRAME_STYLES = {
  rectangle: "Persegi panjang",
  square: "Kotak",
  round: "Bulat",
  oval: "Oval",
  wayfarer: "Wayfarer",
  browline: "Browline",
  aviator: "Aviator",
  geometric: "Geometris",
  cat_eye: "Cat-eye",
  rimless: "Rimless / semi-rimless",
  oversized: "Oversized",
} as const;
type FrameStyle = keyof typeof FRAME_STYLES;

const text = (max: number) => z.string().trim().min(1, "Wajib diisi.").max(max, `Maksimal ${max} karakter.`);
const optionalText = z
  .string()
  .trim()
  .max(60, "Maksimal 60 karakter.")
  .nullable()
  .transform((v) => v || null);
const imageUrl = z.string().trim().max(2000).regex(/^(https?:\/\/|\/(?!\/))/, "Isi dengan alamat gambar dari hasil unggah foto.");
const integer = (message: string) => z.number({ error: message }).int(message).min(0, message).max(1_000_000_000, message);

const frameFields = z.object({
  name: text(100),
  description: text(1000),
  category: text(60),
  material: text(60),
  faceShapes: z.array(z.enum(SHAPE_LABELS, { error: `Pilih dari: ${SHAPE_LABELS.join(", ")}.` })).max(SHAPE_LABELS.length),
  size: z.string().trim().regex(/^\d{2}-\d{2}-\d{3}$/, "Tulis dengan format lebar-jembatan-gagang, misalnya 52-18-145."),
  price: integer("Isi harga dengan angka bulat."),
  image: imageUrl,
  weight: optionalText,
  shape: optionalText,
  style: z.enum(Object.keys(FRAME_STYLES) as [FrameStyle, ...FrameStyle[]], { error: "Pilih gaya frame dari daftar." }),
  color: optionalText,
  gallery: z.array(z.object({ label: text(60), src: imageUrl })).max(8, "Maksimal 8 foto."),
  tryOnAsset: imageUrl.nullable(),
  stock: integer("Isi stok dengan angka bulat."),
  isActive: z.boolean(),
});

export const createFrameBody = frameFields.partial({ weight: true, shape: true, color: true, tryOnAsset: true }).extend({
  id: z
    .string()
    .max(80)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Gunakan huruf kecil, angka, dan tanda hubung.")
    .optional(),
  faceShapes: frameFields.shape.faceShapes.default([]),
  gallery: frameFields.shape.gallery.default([]),
  stock: frameFields.shape.stock.default(10),
  isActive: frameFields.shape.isActive.default(true),
});
export type CreateFrameBody = z.infer<typeof createFrameBody>;

export const updateFrameBody = frameFields.partial();
export type UpdateFrameBody = z.infer<typeof updateFrameBody>;
